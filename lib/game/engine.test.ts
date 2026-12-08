import { test } from "node:test";
import assert from "node:assert/strict";
import { matches, newGame, replay, step, tap, TICK_MS } from "./engine.ts";
import { DEFAULT_CREATION, DEFAULT_GAMEPLAY } from "../settings-defs.ts";
import { layoutPuzzle } from "../puzzles/layout.ts";
import { parseSeed, SEED_PUZZLES } from "../puzzles/seed-data.ts";
import { validatePuzzle } from "../puzzles/validate.ts";

const puzzles = SEED_PUZZLES.map((s) => layoutPuzzle(parseSeed(s.text), DEFAULT_CREATION.grid_rows, DEFAULT_CREATION.grid_cols, s.date));

test("seed puzzles pass validation", () => {
  for (const p of puzzles) {
    const v = validatePuzzle(p, DEFAULT_GAMEPLAY, DEFAULT_CREATION);
    assert.deepEqual(v.problems, [], v.problems.join("\n"));
  }
});

test("layout is deterministic", () => {
  const a = layoutPuzzle(parseSeed(SEED_PUZZLES[0].text), 4, 4, "x");
  const b = layoutPuzzle(parseSeed(SEED_PUZZLES[0].text), 4, 4, "x");
  assert.deepEqual(a, b);
});

test("correct tap scores 100 + speed bonus and raises the streak", () => {
  const g = newGame(puzzles[1], DEFAULT_GAMEPLAY);
  // Let round 0 run 3 s so the speed bonus is partly spent.
  const dur = DEFAULT_GAMEPLAY.round_duration_s * 1000;
  while (g.state.roundElapsedMs < 3000) step(g);
  const i = g.state.slots.findIndex((x) => x.state === "live" && matches(g, x.wordId!, 0));
  assert.ok(i >= 0);
  const left = dur - g.state.roundElapsedMs;
  tap(g, i);
  assert.equal(g.state.score, Math.round(100 + 50 * (left / dur)));
  assert.equal(g.state.multiplier, 1.1);
});

test("wrong tap costs 50, resets the streak, and score never goes below 0", () => {
  const g = newGame(puzzles[1], DEFAULT_GAMEPLAY);
  while (g.state.slots.every((x) => x.state !== "live")) step(g);
  const i = g.state.slots.findIndex((x) => x.state === "live" && !matches(g, x.wordId!, 0));
  tap(g, i);
  assert.equal(g.state.score, 0);
  assert.equal(g.state.multiplier, 1);
  assert.equal(g.state.slots[i].state, "wrong");
});

test("a correctly tapped word never returns", () => {
  const g = newGame(puzzles[1], DEFAULT_GAMEPLAY);
  const tapped = new Set<number>();
  while (g.state.phase !== "over") {
    if (g.state.phase === "round") {
      const i = g.state.slots.findIndex((x) => x.state === "live" && matches(g, x.wordId!, g.state.round));
      if (i >= 0) {
        const id = g.state.slots[i].wordId!;
        assert.ok(!tapped.has(id), "word came back after a correct tap");
        tapped.add(id);
        tap(g, i);
      }
    }
    step(g);
  }
  assert.equal(g.state.endReason, "complete");
});

test("rounds start with at least min_matches_at_round_start matches (top-up)", () => {
  for (const p of puzzles) {
    const g = newGame(p, DEFAULT_GAMEPLAY);
    let lastRound = -1;
    while (g.state.phase !== "over") {
      if (g.state.phase === "round" && g.state.round !== lastRound) {
        lastRound = g.state.round;
        const m = g.state.slots.filter((x) => (x.state === "live" || x.state === "appearing") && matches(g, x.wordId!, g.state.round)).length;
        assert.ok(m >= DEFAULT_GAMEPLAY.min_matches_at_round_start, `round ${lastRound} has ${m}`);
      }
      step(g);
    }
  }
});

test("idle game ends after all rounds with score 0", () => {
  const g = newGame(puzzles[0], DEFAULT_GAMEPLAY);
  while (g.state.phase !== "over") step(g);
  assert.equal(g.state.score, 0);
  const R = puzzles[0].rounds.length;
  assert.equal(g.state.rounds.length, R);
  const totalMs = g.state.tick * TICK_MS;
  assert.ok(totalMs >= R * DEFAULT_GAMEPLAY.round_duration_s * 1000, `game took ${totalMs} ms`);
});

test("tapping every match clears the round early with a bonus", () => {
  const g = newGame(puzzles[1], { ...DEFAULT_GAMEPLAY, tile_lifespan_s: 0 });
  while (g.state.phase === "round" && g.state.round === 0) {
    const i = g.state.slots.findIndex((x) => x.state === "live" && matches(g, x.wordId!, 0));
    if (i >= 0) tap(g, i);
    step(g);
  }
  assert.ok(g.state.rounds[0].cleared, "round 0 should be cleared");
  assert.ok(g.state.roundElapsedMs < 15000 || g.state.phase !== "round");
});

test("replay of a tap log reproduces the score", () => {
  const g = newGame(puzzles[2], DEFAULT_GAMEPLAY);
  let n = 0;
  while (g.state.phase !== "over") {
    if (g.state.phase === "round" && n++ % 20 === 0) {
      const i = g.state.slots.findIndex((x) => x.state === "live");
      if (i >= 0) tap(g, i);
    }
    step(g);
  }
  const r = replay(puzzles[2], DEFAULT_GAMEPLAY, g.state.taps);
  assert.equal(r.score, g.state.score);
  assert.equal(r.correctTaps, g.state.correctTaps);
});

test("per_round refill mode completes", () => {
  const g = newGame(puzzles[1], { ...DEFAULT_GAMEPLAY, refill_mode: "per_round" });
  while (g.state.phase !== "over") step(g);
  assert.equal(g.state.endReason, "complete");
});

test("a perfect player clears every round, the last one included", () => {
  for (const p of puzzles) {
    const g = newGame(p, DEFAULT_GAMEPLAY);
    while (g.state.phase !== "over") {
      if (g.state.phase === "round") {
        const i = g.state.slots.findIndex((x) => x.state === "live" && matches(g, x.wordId!, g.state.round));
        if (i >= 0) tap(g, i);
      }
      step(g);
    }
    assert.equal(g.state.endReason, "complete");
    assert.deepEqual(g.state.rounds.map((r) => r.cleared), p.rounds.map(() => true), `puzzle ${p.rounds[0].category}`);
  }
});
