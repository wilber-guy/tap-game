import assert from "node:assert/strict";
import { test } from "node:test";
import { type FallbackCandidate, pickFallback } from "./fallback.ts";

const c = (id: number, over: Partial<FallbackCandidate> = {}): FallbackCandidate => ({ id, status: "accepted", targetDate: null, problems: 0, lastRun: null, ...over });
const DAY = "2026-12-10";

test("drafts never fill a day", () => {
  assert.equal(pickFallback([c(1, { status: "draft" }), c(2, { status: "draft", lastRun: "2026-11-01" })], DAY), null);
});

test("scheduled puzzles and puzzles with problems are skipped", () => {
  assert.equal(pickFallback([c(1, { status: "scheduled" }), c(2, { problems: 3 })], DAY), null);
});

test("an accepted puzzle that never ran comes before a rerun", () => {
  assert.deepEqual(pickFallback([c(1, { lastRun: "2026-01-01" }), c(5)], DAY), { id: 5, filledBy: "fallback" });
});

test("among never-run puzzles: made for the day, then undated or past, then future; oldest first", () => {
  assert.deepEqual(pickFallback([c(3, { targetDate: "2026-12-20" }), c(4), c(2)], DAY)?.id, 2);
  assert.deepEqual(pickFallback([c(3, { targetDate: "2026-12-20" }), c(4), c(9, { targetDate: DAY })], DAY)?.id, 9);
  assert.deepEqual(pickFallback([c(3, { targetDate: "2026-12-20" })], DAY)?.id, 3);
});

test("with nothing unrun, the puzzle that ran longest ago reruns", () => {
  const list = [c(1, { lastRun: "2026-12-01" }), c(2, { lastRun: "2026-10-05" }), c(3, { lastRun: "2026-11-20" })];
  assert.deepEqual(pickFallback(list, DAY), { id: 2, filledBy: "rerun" });
});

test("rerun_first prefers the oldest run over a fresh puzzle", () => {
  assert.deepEqual(pickFallback([c(1, { lastRun: "2026-12-01" }), c(5)], DAY, "rerun_first"), { id: 1, filledBy: "rerun" });
  assert.deepEqual(pickFallback([c(5)], DAY, "rerun_first"), { id: 5, filledBy: "fallback" });
});

test("nothing accepted means no puzzle", () => {
  assert.equal(pickFallback([], DAY), null);
});
