// The content of one puzzle as the game needs it. Stored in the database as
// rows (see lib/db/schema.ts) and assembled into this shape for play.

export interface PuzzleRound {
  category: string;
  /** Overrides round_duration_s for this round when set. */
  durationS?: number | null;
}

export interface PuzzleWord {
  id: number;
  text: string;
  /** Fit 0..1 against each round's category, indexed by round. */
  fits: number[];
  /** The round this word was picked for (used by per_round refills). */
  round: number;
  /** -1..1, scaled by tile_lifespan_jitter_pct at play time. Fixed per puzzle. */
  lifespanOffset: number;
}

export interface PuzzleContent {
  rows: number;
  cols: number;
  rounds: PuzzleRound[];
  words: PuzzleWord[];
  /** Word id per slot at game start (row-major), null for an empty slot. */
  start: (number | null)[];
  /** Ordered refill deck: word ids. */
  deck: number[];
}
