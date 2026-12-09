import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db/client.ts";
import { layoutPuzzle, type DraftPuzzle } from "../puzzles/layout.ts";
import { validatePuzzle } from "../puzzles/validate.ts";
import { categoryKey, pickFamilies } from "../puzzles/categories.ts";
import { addDays } from "../time.ts";
import { anthropic, describeError, priceUsd, recordUsage } from "./ai.ts";
import { recentCategoryUses } from "./categories.ts";
import { getSettings } from "./settings.ts";

const DraftSchema = z.object({
  theme: z.string().describe("2 to 4 words naming the puzzle in the admin list. Never shown to players."),
  categories: z.array(z.string()).describe("One category per round, in play order."),
  words: z.array(
    z.object({
      text: z.string(),
      round: z.number().int().describe("0-based index of the category this word was picked for. Decoys: spread across rounds."),
      fits: z
        .array(z.object({ category: z.string(), fit: z.number() }))
        .describe("Every category in this puzzle the word fits, with a fit from 0 to 1. Leave out categories it clearly does not fit."),
    }),
  ),
  notes: z.string().describe("Short notes for the reviewer: the two-meaning words and anything debatable."),
});

export type DraftOutput = z.infer<typeof DraftSchema>;

const SYSTEM = `You write daily puzzles for Word Tap, a fast category game.

How it plays: a grid of words sits under a category. The player taps every word that fits before a timer bar runs out, then the next category appears on the same board. Tapped words fade and refill from a deck; untouched words slowly fade away. A correct tap scores; a wrong tap costs points. Every player gets the same puzzle.

What you write: an ordered list of categories (one per round) and every word the puzzle uses, each with a fit score from 0 to 1 against every category in the puzzle.

Rules for a good puzzle:
- Categories are concrete, everyday and quick to judge in a second. Mix kinds across rounds: things, places, actions, qualities. Neighbouring rounds should not overlap so much that the board stays the same.
- Variety matters: players get a new puzzle every day. Avoid the first categories anyone would think of (plain fruit, animal, color, vegetable, country) unless asked. Prefer fresher, specific angles that are still instantly judgeable, such as "Found in a garage", "Has wheels", "Makes a loud noise", "Can be folded", "Breakfast food".
- Each category gets the required number of everyday words that clearly fit, plus some decoys: common words that fit none of the puzzle's categories.
- Two-meaning words: include the required number of words whose different meanings fit two unrelated categories in the puzzle (for example a word that is both a creature and a piece of equipment). They count as correct for every category they fit.
- Matching is generous: a debatable but defensible fit counts (a horse is a Pet, fit about 0.6). Score honestly: 1.0 obvious, 0.6 to 0.9 reasonable, 0.4 to 0.5 generous but fair.
- No arguable words. If a word's fit for ANY category in the puzzle would fall between the reject ceiling and the accept threshold given below, do not use that word. Every fit must be clearly in (at or above the threshold) or clearly out (at or below the ceiling, which you leave out of the list).
- Check every word against every category, not only the one it was picked for. A missed cross-fit makes a correct tap count as wrong, which is the worst error a puzzle can have.
- Words: common, concrete, family friendly, all distinct, no two forms of the same word, short enough to fit a small tile (one or two words, under 14 letters).`;

export async function buildPrompt(targetDate: string | null, direction: string) {
  const { creation: c, gameplay: g } = await getSettings();
  const ref = targetDate ?? new Date().toISOString().slice(0, 10);
  const since = addDays(ref, -c.category_cooldown_days);
  // Recent and queued categories, deduplicated by loose key so "Fruit" and "Fruits" are one entry.
  const uses = await recentCategoryUses(ref, c.category_cooldown_days);
  const recentLabels = [...new Map(uses.map((u) => [categoryKey(u.label), u.label])).values()];
  const recentKeys = new Set(uses.map((u) => categoryKey(u.label)));
  const older = (
    await db()
      .select({ label: schema.categories.label, lastWords: schema.categories.lastWords })
      .from(schema.categories)
      .where(sql`${schema.categories.lastUsed} < ${since}`)
      .orderBy(sql`random()`)
      .limit(40)
  ).filter((o) => !recentKeys.has(categoryKey(o.label)));
  const families = pickFamilies(c.rounds_per_puzzle);
  let recentWords: string[] = [];
  if (c.word_cooldown_days > 0) {
    const rows = await db()
      .select({ text: schema.words.text })
      .from(schema.words)
      .where(gte(schema.words.lastUsed, addDays(ref, -c.word_cooldown_days)));
    recentWords = rows.map((r) => r.text);
  }
  const grid = c.grid_rows * c.grid_cols;
  const total = grid + c.rounds_per_puzzle * c.round_deck_size;
  const perRound = Math.ceil(total / c.rounds_per_puzzle);
  const user = [
    `Write one puzzle${targetDate ? ` for ${targetDate}` : ""}.`,
    direction.trim() ? `Direction from the editor (treat it as a direction, not a rule every word must follow): ${direction.trim()}` : "No direction: pick a varied, fun set.",
    "",
    `Structure: ${c.rounds_per_puzzle} categories. About ${total} words in all (${grid} on the starting board plus ${c.round_deck_size} deck words per round), so about ${perRound} words picked per round.`,
    `Each category: at least ${c.matches_per_round} words that fit it (aim for ${c.matches_per_round + 2}), the rest of that round's words are decoys.`,
    `Two-meaning words: at least ${c.tricky_words_per_puzzle}.`,
    `Accept threshold: ${g.accept_threshold}. Reject ceiling: ${g.reject_ceiling}. No fit may fall between them.`,
    `Start from these kinds of category, one per round, in any order: ${families.join("; ")}. Pick a specific, fresh category within each${direction.trim() ? ", unless the direction says otherwise" : ""}.`,
    recentLabels.length
      ? `Categories already used or queued in the last ${c.category_cooldown_days} days. Do not use any of these, or a close variant (plural, synonym, narrower or wider version): ${recentLabels.join(", ")}.`
      : "No categories are on cooldown.",
    older.length
      ? `Categories that may return, but then at least ${c.category_new_words_pct}% of their matching words must differ from last time:\n${older.map((o) => `- ${o.label}: ${(o.lastWords ?? []).join(", ")}`).join("\n")}`
      : "",
    recentWords.length ? `Words on cooldown (do not use): ${recentWords.join(", ")}.` : "Words may repeat freely from earlier puzzles.",
  ]
    .filter(Boolean)
    .join("\n");
  return { user, creation: c, gameplay: g };
}

/** Turn the model's output into a puzzle draft, dropping arguable words. */
export function toDraft(out: DraftOutput, threshold: number, ceiling: number): { draft: DraftPuzzle; dropped: string[] } {
  const cats = out.categories.map((c) => c.trim()).filter(Boolean);
  const idx = new Map(cats.map((c, i) => [c.toLowerCase(), i]));
  const seen = new Set<string>();
  const dropped: string[] = [];
  const words: DraftPuzzle["words"] = [];
  for (const w of out.words) {
    const text = w.text.trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    const fits = cats.map(() => 0);
    for (const f of w.fits) {
      const i = idx.get(f.category.trim().toLowerCase());
      if (i !== undefined) fits[i] = Math.max(0, Math.min(1, f.fit));
    }
    const arguable = fits.some((f) => f > ceiling && f < threshold);
    if (arguable) {
      dropped.push(text);
      continue;
    }
    // Fits at or below the ceiling are clearly out.
    for (let i = 0; i < fits.length; i++) if (fits[i] <= ceiling) fits[i] = 0;
    seen.add(key);
    words.push({ text, round: Math.max(0, Math.min(cats.length - 1, w.round)), fits });
  }
  return { draft: { rounds: cats.map((category) => ({ category })), words }, dropped };
}

async function progress(jobId: string, p: Record<string, unknown>) {
  await db()
    .update(schema.jobs)
    .set({ progress: p, updatedAt: sql`now()` })
    .where(eq(schema.jobs.id, jobId))
    .catch(() => {});
}

export async function runDraftJob(jobId: string) {
  const [job] = await db().select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
  if (!job) return;
  const input = job.input as { targetDate: string | null; direction: string; model: string; effort: "low" | "medium" | "high" };
  const started = Date.now();
  let inputTokens = 0;
  let outputTokens = 0;
  try {
    const { user, creation, gameplay } = await buildPrompt(input.targetDate, input.direction);
    await progress(jobId, { stage: "writing", chars: 0, words: 0 });
    const isHaiku = input.model.includes("haiku");
    const stream = anthropic().beta.messages.stream({
      model: input.model,
      max_tokens: 64000,
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
      output_config: { effort: input.effort, format: betaZodOutputFormat(DraftSchema) },
      ...(isHaiku ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    });
    let text = "";
    let lastWrite = 0;
    stream.on("text", (delta) => {
      text += delta;
      const now = Date.now();
      if (now - lastWrite > 1500) {
        lastWrite = now;
        void progress(jobId, { stage: "writing", chars: text.length, words: (text.match(/"text"\s*:/g) ?? []).length, seconds: Math.round((now - started) / 1000) });
      }
    });
    const msg = await stream.finalMessage();
    inputTokens = msg.usage.input_tokens;
    outputTokens = msg.usage.output_tokens;
    const usd = await recordUsage({ purpose: "draft", model: input.model, inputTokens, outputTokens, ms: Date.now() - started, jobId });
    if (msg.stop_reason === "refusal") throw new Error("The model declined to write this puzzle. Try another direction.");
    if (msg.stop_reason === "max_tokens") throw new Error("The draft ran out of room before it finished.");
    const body = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = DraftSchema.safeParse(JSON.parse(body));
    if (!parsed.success) throw new Error("The model's reply could not be read as a puzzle.");
    const { draft, dropped } = toDraft(parsed.data, gameplay.accept_threshold, gameplay.reject_ceiling);
    const seed = `${input.targetDate ?? "any"}-${jobId}`;
    const content = layoutPuzzle(draft, creation.grid_rows, creation.grid_cols, seed);
    const v = validatePuzzle(content, gameplay, creation);
    const notes = [parsed.data.notes, dropped.length ? `Dropped as arguable: ${dropped.join(", ")}.` : ""].filter(Boolean).join("\n\n");
    const [p] = await db()
      .insert(schema.puzzles)
      .values({
        status: "draft",
        targetDate: input.targetDate,
        theme: parsed.data.theme,
        notes,
        source: `ai:${input.model}`,
        content,
        problems: v.problems,
        warnings: v.warnings,
      })
      .returning({ id: schema.puzzles.id });
    await db()
      .update(schema.jobs)
      .set({
        status: "done",
        result: { puzzleId: p.id, usd, problems: v.problems.length, dropped: dropped.length },
        progress: { stage: "done" },
        updatedAt: sql`now()`,
        finishedAt: sql`now()`,
      })
      .where(eq(schema.jobs.id, jobId));
  } catch (e) {
    const f = describeError(e);
    await db()
      .update(schema.jobs)
      .set({ status: "failed", error: f.message, result: { usd: priceUsd(input.model, inputTokens, outputTokens) }, updatedAt: sql`now()`, finishedAt: sql`now()` })
      .where(eq(schema.jobs.id, jobId));
  }
}

export async function runningDrafts(): Promise<number> {
  const [r] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.kind, "draft"), eq(schema.jobs.status, "running"), sql`${schema.jobs.updatedAt} > now() - interval '15 minutes'`));
  return r.n;
}
