import "server-only";
import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "../db/client.ts";
import type { PuzzleContent } from "../game/types.ts";
import { todayET } from "../time.ts";

export type PuzzleRow = typeof schema.puzzles.$inferSelect;

export async function getPuzzle(id: number): Promise<PuzzleRow | null> {
  const [p] = await db().select().from(schema.puzzles).where(eq(schema.puzzles.id, id));
  return p ?? null;
}

export async function scheduledPuzzleId(day: string): Promise<number | null> {
  const [row] = await db().select().from(schema.schedule).where(eq(schema.schedule.day, day));
  return row?.puzzleId ?? null;
}

async function scheduleDay(day: string, puzzleId: number, filledBy: string) {
  await db().insert(schema.schedule).values({ day, puzzleId, filledBy }).onConflictDoNothing();
  await db()
    .update(schema.puzzles)
    .set({ status: "published", updatedAt: sql`now()` })
    .where(eq(schema.puzzles.id, puzzleId));
  // Count words and categories as used on this day.
  const p = await getPuzzle(puzzleId);
  if (p) await recordUsage(p.content, day);
  return (await scheduledPuzzleId(day))!;
}

/**
 * The puzzle for a date, filling the date if it is empty (only for today or
 * earlier). Order: the schedule; an approved or published puzzle made for
 * that date; the newest draft that passed validation; the least recently
 * run past puzzle.
 */
export async function puzzleForDay(day: string): Promise<PuzzleRow | null> {
  const existing = await scheduledPuzzleId(day);
  if (existing) return getPuzzle(existing);
  if (day > todayET()) return null;

  const d = db();
  const P = schema.puzzles;
  const [approved] = await d
    .select()
    .from(P)
    .where(and(eq(P.targetDate, day), sql`${P.status} in ('approved','published')`))
    .orderBy(desc(P.updatedAt))
    .limit(1);
  if (approved) return getPuzzle(await scheduleDay(day, approved.id, "admin"));

  const [draft] = await d
    .select()
    .from(P)
    .where(and(eq(P.status, "draft"), sql`jsonb_array_length(${P.problems}) = 0`, sql`(${P.targetDate} = ${day} or ${P.targetDate} is null or ${P.targetDate} < ${day})`))
    .orderBy(sql`${P.targetDate} = ${day} desc`, desc(P.createdAt))
    .limit(1);
  if (draft) return getPuzzle(await scheduleDay(day, draft.id, "auto-draft"));

  const [rerun] = await d
    .select({ id: P.id, last: sql<string>`max(${schema.schedule.day})` })
    .from(P)
    .innerJoin(schema.schedule, eq(schema.schedule.puzzleId, P.id))
    .where(lte(schema.schedule.day, day))
    .groupBy(P.id)
    .orderBy(asc(sql`max(${schema.schedule.day})`))
    .limit(1);
  if (rerun) return getPuzzle(await scheduleDay(day, rerun.id, "rerun"));
  return null;
}

/** Dates a player may open, newest first. */
export async function playableDays(includeFuture: boolean, limit = 60) {
  const today = todayET();
  const S = schema.schedule;
  const rows = await db()
    .select({ day: S.day, puzzleId: S.puzzleId, theme: schema.puzzles.theme })
    .from(S)
    .innerJoin(schema.puzzles, eq(schema.puzzles.id, S.puzzleId))
    .where(includeFuture ? undefined : lte(S.day, today))
    .orderBy(desc(S.day))
    .limit(limit);
  return rows;
}

export async function recordUsage(content: PuzzleContent, day: string) {
  const d = db();
  for (const w of content.words) {
    await d.execute(sql`
      insert into words (text, last_used, times_used) values (${w.text}, ${day}::date, 1)
      on conflict (lower(text)) do update
        set last_used = greatest(words.last_used, excluded.last_used), times_used = words.times_used + 1`);
  }
  for (let r = 0; r < content.rounds.length; r++) {
    const label = content.rounds[r].category;
    const matching = JSON.stringify(content.words.filter((w) => (w.fits[r] ?? 0) >= 0.4).map((w) => w.text.toLowerCase()));
    await d.execute(sql`
      insert into categories (label, last_used, times_used, last_words) values (${label}, ${day}::date, 1, ${matching}::jsonb)
      on conflict (lower(label)) do update
        set last_used = greatest(categories.last_used, excluded.last_used), times_used = categories.times_used + 1,
            last_words = excluded.last_words`);
  }
}

export async function unscheduledReady() {
  const P = schema.puzzles;
  return db()
    .select()
    .from(P)
    .leftJoin(schema.schedule, eq(schema.schedule.puzzleId, P.id))
    .where(isNull(schema.schedule.day));
}
