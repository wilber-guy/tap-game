// Which accepted puzzle fills a day that has nothing scheduled.
// Pure module: used by the server and by tests.

export interface FallbackCandidate {
  id: number;
  status: string;
  /** The date it was made for, if any. */
  targetDate: string | null;
  /** Validation problems when last saved. */
  problems: number;
  /** The latest date it ran on, or null if it never ran. */
  lastRun: string | null;
}

export type FallbackOrder = "unrun_first" | "rerun_first";

export interface FallbackPick {
  id: number;
  filledBy: "fallback" | "rerun";
}

/**
 * Only accepted puzzles that pass every check qualify; drafts never run on
 * their own, and scheduled puzzles are kept for their own dates.
 *
 * Never-run puzzles: one made for this day first, then undated or past-dated
 * ones, then ones made for a later day; oldest (lowest id) first within each.
 * Puzzles that have run: the one that ran longest ago first.
 */
export function pickFallback(candidates: FallbackCandidate[], day: string, order: FallbackOrder = "unrun_first"): FallbackPick | null {
  const ok = candidates.filter((c) => c.status === "accepted" && c.problems === 0);
  const group = (c: FallbackCandidate) => (c.targetDate === day ? 0 : c.targetDate === null || c.targetDate < day ? 1 : 2);
  const unrun = ok.filter((c) => c.lastRun === null).sort((a, b) => group(a) - group(b) || a.id - b.id);
  const ran = ok.filter((c) => c.lastRun !== null).sort((a, b) => (a.lastRun! < b.lastRun! ? -1 : a.lastRun! > b.lastRun! ? 1 : a.id - b.id));
  const fresh = unrun[0] ? { id: unrun[0].id, filledBy: "fallback" as const } : null;
  const rerun = ran[0] ? { id: ran[0].id, filledBy: "rerun" as const } : null;
  return order === "rerun_first" ? (rerun ?? fresh) : (fresh ?? rerun);
}
