"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import type { PuzzleContent } from "@/lib/game/types";
import { layoutPuzzle } from "@/lib/puzzles/layout";
import { validatePuzzle } from "@/lib/puzzles/validate";
import { hasApiKey } from "@/lib/server/ai";
import { runDraftJob, runningDrafts } from "@/lib/server/draft";
import { requireAdmin } from "@/lib/server/gate";
import { getPuzzle, recordUsage, syncStatuses } from "@/lib/server/puzzles";
import { getSettings, saveSettings } from "@/lib/server/settings";
import {
  CREATION_DEFS,
  crossCheck,
  DRAFT_EFFORTS,
  DRAFT_MODELS,
  GAMEPLAY_DEFS,
  parseSite,
  parseStrict,
  type CreationSettings,
  type GameplaySettings,
} from "@/lib/settings-defs";
import { isDay, todayET } from "@/lib/time";

export type ActionResult = { ok: boolean; message: string };

// ---------- Settings ----------

export async function saveRulesAction(which: "gameplay" | "creation", values: Record<string, unknown>): Promise<ActionResult> {
  await requireAdmin();
  const defs = which === "gameplay" ? GAMEPLAY_DEFS : CREATION_DEFS;
  const parsed = parseStrict<Record<string, unknown>>(defs, values);
  if (!parsed.value) return { ok: false, message: parsed.problems.join(" ") };
  const cur = await getSettings();
  const g = (which === "gameplay" ? parsed.value : cur.gameplay) as GameplaySettings;
  const c = (which === "creation" ? parsed.value : cur.creation) as CreationSettings;
  const cross = crossCheck(g, c);
  if (cross.length) return { ok: false, message: cross.join(" ") };
  try {
    await saveSettings(which, parsed.value);
  } catch {
    return { ok: false, message: "Could not save. Nothing was changed." };
  }
  revalidatePath("/admin/settings");
  if (which === "creation" && (c.grid_rows !== cur.creation.grid_rows || c.grid_cols !== cur.creation.grid_cols)) {
    const n = await relayoutUpcoming(c.grid_rows, c.grid_cols);
    return { ok: true, message: `Saved. ${n} puzzle(s) for today, later days or in draft now use the ${c.grid_cols} x ${c.grid_rows} grid.` };
  }
  return { ok: true, message: "Saved." };
}

/** Lay out today's, future and undated puzzles again at a new grid size. Past puzzles keep theirs. */
async function relayoutUpcoming(rows: number, cols: number): Promise<number> {
  const today = todayET();
  const list = await db()
    .select({ id: schema.puzzles.id, content: schema.puzzles.content, targetDate: schema.puzzles.targetDate })
    .from(schema.puzzles)
    .where(sql`${schema.puzzles.targetDate} is null or ${schema.puzzles.targetDate} >= ${today}`);
  let n = 0;
  for (const p of list) {
    const c = p.content;
    if (c.rows === rows && c.cols === cols) continue;
    const draft = { rounds: c.rounds, words: c.words.map((w) => ({ text: w.text, round: w.round, fits: w.fits })) };
    const content = layoutPuzzle(draft, rows, cols, `${p.id}-${rows}x${cols}`);
    const v = await revalidate(content);
    await db().update(schema.puzzles).set({ content, problems: v.problems, warnings: v.warnings, updatedAt: sql`now()` }).where(eq(schema.puzzles.id, p.id));
    n++;
  }
  revalidatePath("/admin/puzzles");
  return n;
}

export async function saveSiteAction(values: Record<string, unknown>): Promise<ActionResult> {
  await requireAdmin();
  const site = parseSite(values);
  if (!(DRAFT_MODELS as readonly string[]).includes(site.draft_model) || !(DRAFT_EFFORTS as readonly string[]).includes(site.draft_effort))
    return { ok: false, message: "Pick a model and an effort." };
  try {
    await saveSettings("site", site);
  } catch {
    return { ok: false, message: "Could not save. Nothing was changed." };
  }
  revalidatePath("/admin/settings");
  return { ok: true, message: "Saved." };
}

// ---------- Puzzles ----------

async function revalidate(content: PuzzleContent) {
  const { gameplay, creation } = await getSettings();
  return validatePuzzle(content, gameplay, creation);
}

export async function savePuzzleAction(id: number, content: PuzzleContent, meta: { theme: string; notes: string; targetDate: string | null }): Promise<ActionResult & { problems?: string[]; warnings?: string[] }> {
  await requireAdmin();
  const p = await getPuzzle(id);
  if (!p) return { ok: false, message: "That puzzle no longer exists." };
  if (meta.targetDate && !isDay(meta.targetDate)) return { ok: false, message: "Enter the date as YYYY-MM-DD." };
  const clean = normalize(content);
  const v = await revalidate(clean);
  await db()
    .update(schema.puzzles)
    .set({ content: clean, theme: meta.theme.trim(), notes: meta.notes, targetDate: meta.targetDate || null, problems: v.problems, warnings: v.warnings, updatedAt: sql`now()`, ...(p.source === "seed" ? { source: "manual" as const } : {}) })
    .where(eq(schema.puzzles.id, id));
  revalidatePath(`/admin/puzzles/${id}`);
  return { ok: true, message: v.problems.length ? `Saved, with ${v.problems.length} problem(s) to fix before it can be accepted.` : "Saved. It passes every check.", ...v };
}

/** Keep content consistent: fits sized to rounds, start/deck only reference existing words. */
function normalize(c: PuzzleContent): PuzzleContent {
  const ids = new Set(c.words.map((w) => w.id));
  const words = c.words.map((w) => ({
    ...w,
    text: w.text.trim(),
    round: Math.max(0, Math.min(c.rounds.length - 1, w.round)),
    fits: c.rounds.map((_, r) => {
      const f = Number(w.fits[r] ?? 0);
      return Number.isFinite(f) ? Math.max(0, Math.min(1, Math.round(f * 100) / 100)) : 0;
    }),
  }));
  const start = c.start.map((x) => (x !== null && ids.has(x) ? x : null));
  const onStart = new Set(start.filter((x): x is number => x !== null));
  const deck = c.deck.filter((x) => ids.has(x) && !onStart.has(x));
  for (const w of words) if (!onStart.has(w.id) && !deck.includes(w.id)) deck.push(w.id);
  return { ...c, rounds: c.rounds.map((r) => ({ category: r.category.trim(), durationS: r.durationS || null })), words, start, deck };
}

export async function relayoutPuzzleAction(id: number): Promise<ActionResult> {
  await requireAdmin();
  const p = await getPuzzle(id);
  if (!p) return { ok: false, message: "That puzzle no longer exists." };
  const c = p.content;
  const draft = { rounds: c.rounds, words: c.words.map((w) => ({ text: w.text, round: w.round, fits: w.fits })) };
  const { creation } = await getSettings();
  const content = layoutPuzzle(draft, creation.grid_rows, creation.grid_cols, `${id}-${Date.now()}`);
  const v = await revalidate(content);
  await db().update(schema.puzzles).set({ content, problems: v.problems, warnings: v.warnings, updatedAt: sql`now()` }).where(eq(schema.puzzles.id, id));
  revalidatePath(`/admin/puzzles/${id}`);
  return { ok: true, message: "New starting board and deck order made." };
}

function refreshPuzzlePages(id?: number) {
  if (id) revalidatePath(`/admin/puzzles/${id}`);
  revalidatePath("/admin/puzzles");
  revalidatePath("/admin/schedule");
}

/** Accept a draft into the pool, or send a puzzle back to draft (which takes it off today and later dates). */
export async function setStatusAction(id: number, status: "draft" | "accepted"): Promise<ActionResult> {
  await requireAdmin();
  const p = await getPuzzle(id);
  if (!p) return { ok: false, message: "That puzzle no longer exists." };
  if (status === "accepted") {
    const v = await revalidate(p.content);
    if (v.problems.length) return { ok: false, message: "Fix the problems listed before accepting." };
    await db().update(schema.puzzles).set({ status: "accepted", problems: v.problems, warnings: v.warnings, updatedAt: sql`now()` }).where(eq(schema.puzzles.id, id));
  } else {
    await db().execute(sql`delete from schedule where puzzle_id = ${id} and day >= ${todayET()}::date`);
    await db().update(schema.puzzles).set({ status: "draft", updatedAt: sql`now()` }).where(eq(schema.puzzles.id, id));
  }
  await syncStatuses();
  refreshPuzzlePages(id);
  return { ok: true, message: status === "accepted" ? "Accepted. Schedule it for a date, or the fallback can use it on an empty day." : "Back to draft. It won't run until it's accepted again." };
}

/** Put a puzzle on a date (today or later), replacing whatever was there. Scheduling a draft accepts it. */
export async function scheduleAction(id: number, day: string): Promise<ActionResult> {
  await requireAdmin();
  if (!isDay(day)) return { ok: false, message: "Enter the date as YYYY-MM-DD." };
  if (day < todayET()) return { ok: false, message: "Pick today or a later date. Past dates keep what ran." };
  const p = await getPuzzle(id);
  if (!p) return { ok: false, message: "That puzzle no longer exists." };
  const v = await revalidate(p.content);
  if (v.problems.length) return { ok: false, message: "Fix the problems listed before scheduling." };
  await db().execute(sql`
    insert into schedule (day, puzzle_id, filled_by) values (${day}::date, ${id}, 'admin')
    on conflict (day) do update set puzzle_id = excluded.puzzle_id, filled_by = 'admin', created_at = now()`);
  await db().update(schema.puzzles).set({ status: "scheduled", targetDate: p.targetDate ?? day, updatedAt: sql`now()` }).where(eq(schema.puzzles.id, id));
  await syncStatuses();
  await recordUsage(p.content, day);
  refreshPuzzlePages(id);
  return { ok: true, message: `Scheduled for ${day}.` };
}

export async function unscheduleDayAction(day: string): Promise<ActionResult> {
  await requireAdmin();
  if (!isDay(day)) return { ok: false, message: "Bad date." };
  if (day < todayET()) return { ok: false, message: "Past dates keep what ran." };
  await db().execute(sql`delete from schedule where day = ${day}::date`);
  await syncStatuses();
  refreshPuzzlePages();
  return { ok: true, message: `${day} cleared.` };
}

export async function deletePuzzleAction(id: number): Promise<ActionResult> {
  await requireAdmin();
  const [{ n }] = (await db().execute(sql`select count(*)::int as n from plays where puzzle_id = ${id}`)) as unknown as { n: number }[];
  if (n > 0) return { ok: false, message: "This puzzle has plays, so it can't be deleted. Move it back to draft instead." };
  await db().execute(sql`delete from schedule where puzzle_id = ${id}`);
  await db().delete(schema.puzzles).where(eq(schema.puzzles.id, id));
  refreshPuzzlePages();
  redirect("/admin/puzzles");
}

export async function duplicatePuzzleAction(id: number): Promise<ActionResult> {
  await requireAdmin();
  const p = await getPuzzle(id);
  if (!p) return { ok: false, message: "That puzzle no longer exists." };
  const [n] = await db()
    .insert(schema.puzzles)
    .values({ status: "draft", targetDate: null, theme: `${p.theme} (copy)`, notes: p.notes, source: "manual", content: p.content, problems: p.problems, warnings: p.warnings })
    .returning({ id: schema.puzzles.id });
  redirect(`/admin/puzzles/${n.id}`);
}

// ---------- AI drafting ----------

export async function startDraftAction(input: { targetDate: string | null; direction: string; model: string; effort: string }): Promise<ActionResult & { jobId?: string }> {
  await requireAdmin();
  if (!hasApiKey()) return { ok: false, message: "No ANTHROPIC_API_KEY is set. Add it in the Vercel project settings and redeploy." };
  if (input.targetDate && !isDay(input.targetDate)) return { ok: false, message: "Enter the date as YYYY-MM-DD." };
  if (!(DRAFT_MODELS as readonly string[]).includes(input.model) || !(DRAFT_EFFORTS as readonly string[]).includes(input.effort))
    return { ok: false, message: "Pick a model and an effort." };
  if ((await runningDrafts()) >= 6) return { ok: false, message: "Six drafts are already being written. Wait for one to finish." };
  const [job] = await db()
    .insert(schema.jobs)
    .values({ kind: "draft", input: { ...input, direction: input.direction.slice(0, 500) }, progress: { stage: "queued" } })
    .returning({ id: schema.jobs.id });
  after(() => runDraftJob(job.id));
  return { ok: true, message: "Drafting started.", jobId: job.id };
}

/** Start drafts for empty dates in the buffer window, up to the concurrency limit. */
export async function fillBufferAction(): Promise<ActionResult> {
  await requireAdmin();
  if (!hasApiKey()) return { ok: false, message: "No ANTHROPIC_API_KEY is set. Add it in the Vercel project settings and redeploy." };
  const { creation, site } = await getSettings();
  const today = todayET();
  const rows = (await db().execute(sql`
    select d::date::text as day from generate_series(${today}::date + 1, ${today}::date + ${creation.puzzle_buffer_days}::int, interval '1 day') d
    where not exists (select 1 from schedule s where s.day = d::date)
      and not exists (select 1 from puzzles p where p.target_date = d::date)
      and not exists (select 1 from jobs j where j.kind = 'draft' and j.status = 'running' and j.input->>'targetDate' = d::date::text)
    order by d`)) as unknown as { day: string }[];
  let started = 0;
  for (const r of rows) {
    if ((await runningDrafts()) >= 6) break;
    const res = await startDraftAction({ targetDate: r.day, direction: "", model: site.draft_model, effort: site.draft_effort });
    if (!res.ok) return { ok: started > 0, message: `Started ${started}. ${res.message}` };
    started++;
  }
  if (!rows.length) return { ok: true, message: `The next ${creation.puzzle_buffer_days} days already have puzzles or drafts.` };
  return { ok: true, message: `Started ${started} draft(s) for ${rows.length} empty day(s)${started < rows.length ? ". Press again when these finish for the rest" : ""}.` };
}

export async function dismissJobAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  await db().execute(sql`update jobs set status = case when status = 'running' then 'stopped' else status end, progress = progress || '{"dismissed":true}'::jsonb where id = ${id}::uuid`);
  revalidatePath("/admin/create");
  return { ok: true, message: "Dismissed." };
}

/** Start a hand-made puzzle from the Create page. It starts as a draft. */
export async function newBlankPuzzleAction(form: FormData): Promise<void> {
  await requireAdmin();
  const { creation } = await getSettings();
  const theme = String(form.get("theme") ?? "").trim().slice(0, 120) || "New puzzle";
  const rawDate = String(form.get("targetDate") ?? "");
  const targetDate = isDay(rawDate) ? rawDate : null;
  const cats = String(form.get("categories") ?? "")
    .split(/\n|,/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 30);
  const n = cats.length || creation.rounds_per_puzzle;
  const rounds = Array.from({ length: n }, (_, i) => ({ category: cats[i] ?? `Category ${i + 1}` }));
  const content = layoutPuzzle({ rounds, words: [] }, creation.grid_rows, creation.grid_cols, String(Date.now()));
  const v = await revalidate(content);
  const [p] = await db()
    .insert(schema.puzzles)
    .values({ status: "draft", targetDate, theme, source: "manual", content, problems: v.problems, warnings: v.warnings })
    .returning({ id: schema.puzzles.id });
  redirect(`/admin/puzzles/${p.id}`);
}
