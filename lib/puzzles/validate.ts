// Automatic checks from the design doc's puzzle pipeline. Pure.

import { matches, newGame, step, tap, type Game } from "../game/engine.ts";
import type { PuzzleContent } from "../game/types.ts";
import type { CreationSettings, GameplaySettings } from "../settings-defs.ts";

export interface ValidationResult {
  problems: string[];
  warnings: string[];
}

export function validatePuzzle(p: PuzzleContent, g: GameplaySettings, c: CreationSettings): ValidationResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const R = p.rounds.length;
  if (R === 0) problems.push("The puzzle has no rounds.");
  if (p.start.length !== p.rows * p.cols) problems.push(`The starting board has ${p.start.length} slots, expected ${p.rows * p.cols}.`);

  const seen = new Map<string, number>();
  for (const w of p.words) {
    const k = w.text.trim().toLowerCase();
    if (!k) problems.push(`Word #${w.id} is empty.`);
    if (seen.has(k)) problems.push(`"${w.text}" appears twice.`);
    seen.set(k, w.id);
  }

  const cats = new Set<string>();
  p.rounds.forEach((r, i) => {
    const k = r.category.trim().toLowerCase();
    if (!k) problems.push(`Round ${i + 1} has no category.`);
    if (cats.has(k)) problems.push(`Category "${r.category}" is used twice.`);
    cats.add(k);
  });

  // Arguable words: fit strictly between reject_ceiling and accept_threshold.
  for (const w of p.words) {
    w.fits.forEach((f, r) => {
      if (f > g.reject_ceiling && f < g.accept_threshold)
        problems.push(`"${w.text}" is arguable for ${p.rounds[r]?.category} (fit ${f.toFixed(2)}). Raise it to ${g.accept_threshold} or lower it to ${g.reject_ceiling}.`);
    });
  }

  // Enough matches per category.
  p.rounds.forEach((r, i) => {
    const n = p.words.filter((w) => (w.fits[i] ?? 0) >= g.accept_threshold).length;
    if (n < c.matches_per_round) problems.push(`${r.category} has ${n} matching words; needs at least ${c.matches_per_round}.`);
  });

  // Two-meaning words.
  const tricky = p.words.filter((w) => w.fits.filter((f) => f >= g.accept_threshold).length >= 2).length;
  if (tricky < c.tricky_words_per_puzzle) warnings.push(`Only ${tricky} words fit more than one category; the target is ${c.tricky_words_per_puzzle}.`);

  if (!problems.length) {
    for (const mode of ["continuous", "per_round"] as const) {
      for (const bot of ["fast", "idle"] as const) {
        const issues = simulate(p, { ...g, refill_mode: mode }, bot);
        for (const s of issues) problems.push(`${mode === "continuous" ? "Continuous" : "Per-round"} refills, ${bot === "fast" ? "fast player" : "idle player"}: ${s}`);
      }
    }
  }
  return { problems: dedupe(problems), warnings };
}

/** Play the puzzle with a simple bot and report rounds that start short or a board that runs thin. */
export function simulate(p: PuzzleContent, g: GameplaySettings, bot: "fast" | "idle"): string[] {
  const game: Game = newGame(p, g);
  const issues: string[] = [];
  let nextTapAt = 0;
  const checkRoundStart = () => {
    const st = game.state;
    const live = st.slots.filter((x) => (x.state === "live" || x.state === "appearing") && x.wordId !== null);
    const m = live.filter((x) => matches(game, x.wordId!, st.round)).length;
    if (m < g.min_matches_at_round_start) issues.push(`round ${st.round + 1} (${p.rounds[st.round].category}) starts with ${m} matching tiles.`);
  };
  checkRoundStart();
  let guard = 0;
  while (game.state.phase !== "over" && guard++ < 500_000) {
    const before = game.state.events.length;
    if (bot === "fast" && game.state.phase === "round" && game.state.tick >= nextTapAt) {
      const i = game.state.slots.findIndex((x) => x.state === "live" && matches(game, x.wordId!, game.state.round));
      if (i >= 0) {
        tap(game, i);
        nextTapAt = game.state.tick + 25; // about 0.4 s per tap
      }
    }
    step(game);
    for (const e of game.state.events.slice(before)) if (e.kind === "round_start") checkRoundStart();
  }
  if (game.state.endReason === "too_thin") issues.push(`the board ran too thin before round ${game.state.round + 2}.`);
  return issues;
}

function dedupe(a: string[]) {
  return [...new Set(a)];
}
