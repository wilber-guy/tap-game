import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db/client";
import { replay } from "@/lib/game/engine";
import { isAdmin, playStatus } from "@/lib/server/gate";
import { getPuzzle } from "@/lib/server/puzzles";
import { getSettings } from "@/lib/server/settings";
import { GAMEPLAY_DEFS, parseLenient, type GameplaySettings } from "@/lib/settings-defs";

const Body = z.object({
  playerId: z.string().min(8).max(64),
  name: z.string().max(24).nullable().optional(),
  puzzleId: z.number().int(),
  day: z.string().nullable().optional(),
  taps: z.array(z.object({ tick: z.number().int().min(0), slot: z.number().int().min(0).max(48) })).max(2000),
  endTick: z.number().int().min(0),
  endReason: z.enum(["complete", "too_thin", "quit"]).nullable(),
  score: z.number().int(),
  rules: z.record(z.string(), z.unknown()),
  playtest: z.boolean().optional(),
});

export async function POST(req: Request) {
  if ((await playStatus()) !== "allowed") return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const b = parsed.data;
  const puzzle = await getPuzzle(b.puzzleId);
  if (!puzzle) return NextResponse.json({ error: "Unknown puzzle." }, { status: 404 });

  // Replay the tap log under the rules the browser played with. The play is
  // "verified" when those rules are the current ones and the replay agrees.
  const rules = parseLenient<GameplaySettings>(GAMEPLAY_DEFS, b.rules);
  const { gameplay } = await getSettings();
  const sameRules = JSON.stringify(rules) === JSON.stringify(gameplay);
  const st = replay(puzzle.content, rules, b.taps, b.endReason === "quit" ? b.endTick : undefined);
  const words = new Map(puzzle.content.words.map((w) => [w.id, w.text]));
  const text = (id: number) => words.get(id) ?? `#${id}`;
  const verified = sameRules && st.score === b.score;

  const admin = !!b.playtest && (await isAdmin());
  const name = b.name?.trim() || null;
  const d = db();
  await d
    .insert(schema.players)
    .values({ id: b.playerId, name })
    .onConflictDoUpdate({ target: schema.players.id, set: { lastSeen: sql`now()`, ...(name ? { name } : {}) } });

  const row = {
    playerId: b.playerId,
    puzzleId: b.puzzleId,
    day: b.day ?? null,
    admin,
    score: st.score,
    roundsPlayed: st.rounds.length,
    correct: st.correctTaps,
    wrong: st.wrongTaps,
    bestStreak: st.bestStreak,
    endReason: st.endReason ?? "quit",
    verified,
    taps: b.taps,
    // Words as text, so a play reads on its own: hits, wrong taps, and matches left untapped.
    rounds: st.rounds.map((r) => ({
      category: r.category,
      points: r.points,
      cleared: r.cleared,
      wrong: r.wrong,
      hits: r.found.map(text),
      misses: r.wrongIds.map(text),
      untapped: r.seenMatches.filter((id) => !r.found.includes(id) && !st.retired[id]).map(text),
    })),
    rules,
  };
  let ranked = false;
  if (!admin) {
    const inserted = await d.insert(schema.plays).values({ ...row, ranked: true }).onConflictDoNothing().returning({ id: schema.plays.id });
    ranked = inserted.length > 0;
  }
  if (!ranked) await d.insert(schema.plays).values({ ...row, ranked: false });
  return NextResponse.json({ ranked, verified, score: st.score });
}
