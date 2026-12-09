import "server-only";
import { eq, isNull, sql } from "drizzle-orm";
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
 * The puzzle for a date, filling the date if it is empty (only for today:
 * an old date nobody opened stays empty, so a stray /day/<old date> link can't
 * rerun a puzzle there and renumber the puzzle list). Order: the schedule;
 * else an accepted puzzle chosen by pickFallback (see lib/puzzles/fallback.ts).
 * Drafts never run on their own.
 */
export async function puzzleForDay(day: string): Promise<PuzzleRow | null> {
  const existing = await scheduledPuzzleId(day);
  if (existing) return getPuzzle(existing);
  if (day !== todayET()) return null;
  const pick = await previewFallback(day);
  if (!pick) return null;
  return getPuzzle(await scheduleDay(day, pick.id, pick.filledBy));
}

export interface AvailablePuzzle {
  puzzleId: number;
  /** 1 for the first puzzle that ever ran, counting up in the order puzzles first ran. */
  number: number;
  /** The date it first ran; its page is /day/<firstDay>. */
  firstDay: string;
  /** It is today's puzzle (possibly a rerun). */
  today: boolean;
}

/**
 * Puzzles a player may open, numbered by when each first ran, newest first.
 * A puzzle that ran on several dates (the fallback can rerun one) appears once.
 * Future dates are only included for beta testers and admins.
 */
export async function availablePuzzles(includeFuture: boolean): Promise<AvailablePuzzle[]> {
  const today = todayET();
  const rows = (await db().execute(sql`
    select puzzle_id, min(day)::text as first_day, bool_or(day = ${today}::date) as today from schedule
    ${includeFuture ? sql`` : sql`where day <= ${today}::date`}
    group by puzzle_id order by first_day, puzzle_id`)) as unknown as { puzzle_id: number; first_day: string; today: boolean }[];
  return rows.map((r, i) => ({ puzzleId: r.puzzle_id, number: i + 1, firstDay: r.first_day, today: !!r.today })).reverse();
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
