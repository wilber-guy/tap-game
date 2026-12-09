import "server-only";
import { desc, eq, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "../db/client.ts";
import type { PuzzleContent } from "../game/types.ts";
import { type FallbackCandidate, pickFallback } from "../puzzles/fallback.ts";
import { todayET } from "../time.ts";
import { getSettings } from "./settings.ts";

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
  await syncStatuses();
  // Count words and categories as used on this day.
  const p = await getPuzzle(puzzleId);
  if (p) await recordUsage(p.content, day);
  return (await scheduledPuzzleId(day))!;
}

/**
 * Keep accepted and scheduled in step with the schedule: a reviewed puzzle is
 * "scheduled" while it has a date today or later, and "accepted" otherwise.
 * Drafts are never touched.
 */
export async function syncStatuses() {
  const today = todayET();
  await db().execute(sql`
    update puzzles p set status = x.want
    from (
      select q.id, case when exists (select 1 from schedule s where s.puzzle_id = q.id and s.day >= ${today}::date)
        then 'scheduled' else 'accepted' end as want
      from puzzles q where q.status <> 'draft'
    ) x
    where p.id = x.id and p.status <> x.want`);
}

/** Every accepted puzzle with the latest date it ran on, for the fallback. */
export async function fallbackCandidates(): Promise<FallbackCandidate[]> {
  const rows = (await db().execute(sql`
    select p.id, p.status, p.target_date::text as target_date, jsonb_array_length(p.problems)::int as problems,
      (select max(s.day)::text from schedule s where s.puzzle_id = p.id) as last_run
    from puzzles p where p.status = 'accepted'`)) as unknown as { id: number; status: string; target_date: string | null; problems: number; last_run: string | null }[];
  return rows.map((r) => ({ id: r.id, status: r.status, targetDate: r.target_date, problems: r.problems, lastRun: r.last_run }));
}

/** What the fallback would put on an empty day right now. */
export async function previewFallback(day: string) {
  const { creation } = await getSettings();
  return pickFallback(await fallbackCandidates(), day, creation.fallback_order);
}

/**
 * The puzzle for a date, filling the date if it is empty (only for today or
 * earlier). Order: the schedule; else an accepted puzzle chosen by
 * pickFallback (see lib/puzzles/fallback.ts). Drafts never run on their own.
 */
export async function puzzleForDay(day: string): Promise<PuzzleRow | null> {
  const existing = await scheduledPuzzleId(day);
  if (existing) return getPuzzle(existing);
  if (day > todayET()) return null;
  const pick = await previewFallback(day);
  if (!pick) return null;
  return getPuzzle(await scheduleDay(day, pick.id, pick.filledBy));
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
