// Turns a puzzle's words and categories into a fixed starting board, deck
// order and lifespan spread. Seeded, so the same input always gives the same
// layout. Pure: used by the seed script, the AI creator and the admin editor.

import type { PuzzleContent } from "../game/types.ts";

export interface DraftWord {
  text: string;
  /** Round the word was picked for. */
  round: number;
  /** Fit 0..1 per round. */
  fits: number[];
}

export interface DraftPuzzle {
  rounds: { category: string; durationS?: number | null }[];
  words: DraftWord[];
}

export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Starting board: round 0's words first (so the first category is well
 * stocked), then round 1's, and so on until the grid is full; positions are
 * shuffled. Deck: every remaining word, grouped by round in round order,
 * shuffled within each round.
 */
export function layoutPuzzle(draft: DraftPuzzle, rows: number, cols: number, seed: string): PuzzleContent {
  const rnd = seededRandom(seed);
  const words = draft.words.map((w, i) => ({
    id: i + 1,
    text: w.text,
    round: Math.max(0, Math.min(draft.rounds.length - 1, w.round)),
    fits: draft.rounds.map((_, r) => clamp01(w.fits[r] ?? 0)),
    lifespanOffset: Math.round((rnd() * 2 - 1) * 1000) / 1000,
  }));
  const byRound = draft.rounds.map((_, r) => shuffle(words.filter((w) => w.round === r), rnd));
  const ordered = byRound.flat();
  const n = rows * cols;
  const startIds = ordered.slice(0, n).map((w) => w.id);
  const deck = ordered.slice(n).map((w) => w.id);
  const start: (number | null)[] = shuffle(startIds, rnd);
  while (start.length < n) start.push(null);
  return {
    rows,
    cols,
    rounds: draft.rounds.map((r) => ({ category: r.category, durationS: r.durationS ?? null })),
    words,
    start,
    deck,
  };
}

function clamp01(x: number) {
  return Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0;
}
