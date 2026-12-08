// Word Tap rules engine. Pure and deterministic: the same puzzle, settings and
// tap log (tick + slot) always give the same game. The browser runs it in real
// time; the server can replay a tap log to check a reported score.
//
// Time advances in fixed ticks of TICK_MS. A tap is applied before the tick it
// is logged on.

import type { GameplaySettings } from "../settings-defs.ts";
import type { PuzzleContent, PuzzleWord } from "./types.ts";

export const TICK_MS = 16;

export type TileState = "appearing" | "live" | "correct" | "wrong" | "expired" | "empty";

export interface Slot {
  state: TileState;
  wordId: number | null;
  /** Time spent in the current state. */
  stateMs: number;
  /** Lifespan used so far (ticks only while decay runs). */
  ageMs: number;
  /** 0 means no decay. */
  lifespanMs: number;
  /** Monotonic counter: when the tile appeared (for "oldest" ordering and React keys). */
  serial: number;
}

export type Phase = "intermission" | "round" | "over";
export type EndReason = "complete" | "too_thin" | "quit";

export interface TapRecord {
  tick: number;
  slot: number;
}

export interface GameEvent {
  kind: "correct" | "wrong" | "round_clear" | "round_start" | "round_end" | "game_over";
  slot?: number;
  points?: number;
  round?: number;
}

export interface RoundStats {
  category: string;
  found: number[];
  /** Matching words that showed on the board this round (live at some point). */
  seenMatches: number[];
  expiredMatches: number;
  cleared: boolean;
  wrong: number;
  /** Words tapped wrongly this round, in tap order. */
  wrongIds: number[];
  points: number;
}

export interface GameState {
  tick: number;
  phase: Phase;
  round: number;
  roundElapsedMs: number;
  phaseLeftMs: number;
  slots: Slot[];
  /** Next unread deck index (continuous) or per-round cursors. */
  deckPos: number;
  deckUsed: boolean[];
  returnPool: number[];
  retired: boolean[];
  score: number;
  multiplier: number;
  streak: number;
  bestStreak: number;
  correctTaps: number;
  wrongTaps: number;
  rounds: RoundStats[];
  taps: TapRecord[];
  events: GameEvent[];
  endReason: EndReason | null;
  serial: number;
}

export interface Game {
  puzzle: PuzzleContent;
  settings: GameplaySettings;
  byId: Map<number, PuzzleWord>;
  deckIndexOf: Map<number, number[]>;
  state: GameState;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function newGame(puzzle: PuzzleContent, settings: GameplaySettings): Game {
  const byId = new Map(puzzle.words.map((w) => [w.id, w]));
  const deckIndexOf = new Map<number, number[]>();
  puzzle.deck.forEach((id, i) => {
    const list = deckIndexOf.get(id) ?? [];
    list.push(i);
    deckIndexOf.set(id, list);
  });
  const maxId = Math.max(0, ...puzzle.words.map((w) => w.id));
  const state: GameState = {
    tick: 0,
    phase: "intermission",
    round: -1,
    roundElapsedMs: 0,
    phaseLeftMs: 0,
    slots: [],
    deckPos: 0,
    deckUsed: puzzle.deck.map(() => false),
    returnPool: [],
    retired: new Array(maxId + 1).fill(false),
    score: 0,
    multiplier: 1,
    streak: 0,
    bestStreak: 0,
    correctTaps: 0,
    wrongTaps: 0,
    rounds: [],
    taps: [],
    events: [],
    endReason: null,
    serial: 0,
  };
  const game: Game = { puzzle, settings, byId, deckIndexOf, state };
  const n = puzzle.rows * puzzle.cols;
  for (let i = 0; i < n; i++) {
    const id = puzzle.start[i] ?? null;
    state.slots.push(id === null ? emptySlot(0) : placeTile(game, id, "live"));
  }
  // Starting-board words are used up from the deck if they also appear there.
  for (const id of puzzle.start) if (id !== null && id !== undefined) markDeckUsed(game, id);
  startRound(game, 0);
  return game;
}

function emptySlot(waitMs: number): Slot {
  return { state: "empty", wordId: null, stateMs: -waitMs, ageMs: 0, lifespanMs: 0, serial: 0 };
}

function lifespanFor(game: Game, id: number): number {
  const s = game.settings;
  if (s.tile_lifespan_s <= 0) return 0;
  const w = game.byId.get(id)!;
  const jitter = (s.tile_lifespan_jitter_pct / 100) * w.lifespanOffset;
  return Math.max(1000, Math.round(s.tile_lifespan_s * 1000 * (1 + jitter)));
}

function placeTile(game: Game, id: number, state: TileState = "appearing"): Slot {
  game.state.serial++;
  return { state, wordId: id, stateMs: 0, ageMs: 0, lifespanMs: lifespanFor(game, id), serial: game.state.serial };
}

function markDeckUsed(game: Game, id: number) {
  for (const i of game.deckIndexOf.get(id) ?? []) game.state.deckUsed[i] = true;
}

export function fitOf(game: Game, id: number, round: number): number {
  return game.byId.get(id)?.fits[round] ?? 0;
}

export function matches(game: Game, id: number, round: number): boolean {
  return fitOf(game, id, round) >= game.settings.accept_threshold;
}

function onBoard(game: Game, id: number): boolean {
  return game.state.slots.some((s) => s.wordId === id && s.state !== "empty");
}

function available(game: Game, id: number): boolean {
  return !game.state.retired[id] && !onBoard(game, id);
}

function inScope(game: Game, id: number): boolean {
  if (game.settings.refill_mode !== "per_round") return true;
  return game.byId.get(id)?.round === game.state.round;
}

/** Take the next word for a refill, or null when none is available. */
function drawNext(game: Game, predicate?: (id: number) => boolean): number | null {
  const st = game.state;
  const deck = game.puzzle.deck;
  // Deck first, in order.
  for (let i = predicate ? 0 : st.deckPos; i < deck.length; i++) {
    if (st.deckUsed[i]) {
      if (!predicate && i === st.deckPos) st.deckPos++;
      continue;
    }
    const id = deck[i];
    if (st.retired[id]) {
      st.deckUsed[i] = true;
      continue;
    }
    if (!inScope(game, id)) continue;
    if (onBoard(game, id)) continue;
    if (predicate && !predicate(id)) continue;
    st.deckUsed[i] = true;
    return id;
  }
  // Then words that expired or were tapped wrongly, oldest first.
  for (let j = 0; j < st.returnPool.length; j++) {
    const id = st.returnPool[j];
    if (!available(game, id) || !inScope(game, id)) continue;
    if (predicate && !predicate(id)) continue;
    st.returnPool.splice(j, 1);
    return id;
  }
  return null;
}

function hasAnyAvailable(game: Game): boolean {
  const st = game.state;
  for (let i = 0; i < game.puzzle.deck.length; i++) {
    if (st.deckUsed[i]) continue;
    const id = game.puzzle.deck[i];
    if (available(game, id) && inScope(game, id)) return true;
  }
  return st.returnPool.some((id) => available(game, id) && inScope(game, id));
}

function isLiveish(s: Slot) {
  return s.state === "live" || s.state === "appearing";
}

function releaseWord(game: Game, id: number) {
  if (!game.state.retired[id] && !game.state.returnPool.includes(id)) game.state.returnPool.push(id);
}

function roundDurationMs(game: Game, r: number): number {
  const d = game.puzzle.rounds[r]?.durationS;
  return (d && d > 0 ? d : game.settings.round_duration_s) * 1000;
}

function noteSeen(game: Game, s: Slot) {
  const st = game.state;
  if (st.phase !== "round" || s.wordId === null) return;
  const rs = st.rounds[st.round];
  if (matches(game, s.wordId, st.round) && !rs.seenMatches.includes(s.wordId)) rs.seenMatches.push(s.wordId);
}

function startRound(game: Game, r: number) {
  const st = game.state;
  const s = game.settings;
  st.round = r;
  st.phase = "round";
  st.roundElapsedMs = 0;
  st.phaseLeftMs = roundDurationMs(game, r);
  st.rounds.push({ category: game.puzzle.rounds[r].category, found: [], seenMatches: [], expiredMatches: 0, cleared: false, wrong: 0, wrongIds: [], points: 0 });

  // 1. Empty slots refill now.
  for (let i = 0; i < st.slots.length; i++) {
    if (st.slots[i].state === "empty") {
      const id = drawNext(game);
      if (id !== null) st.slots[i] = placeTile(game, id);
    }
  }

  // 2. Top up to min_matches_at_round_start by expiring the oldest non-matching tiles early.
  const matchingLive = () => st.slots.filter((x) => isLiveish(x) && x.wordId !== null && matches(game, x.wordId, r)).length;
  let need = s.min_matches_at_round_start - matchingLive();
  while (need > 0) {
    const victims = st.slots
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => isLiveish(x) && x.wordId !== null && !matches(game, x.wordId, r))
      .sort((a, b) => b.x.ageMs / (b.x.lifespanMs || 1) - a.x.ageMs / (a.x.lifespanMs || 1) || a.x.serial - b.x.serial);
    if (!victims.length) break;
    const id = drawNext(game, (w) => matches(game, w, r));
    if (id === null) break;
    const v = victims[0];
    releaseWord(game, v.x.wordId!);
    st.slots[v.i] = placeTile(game, id);
    need--;
  }

  // 3. Board too thin: deck spent and too few live tiles.
  const live = st.slots.filter(isLiveish).length;
  if (live < s.min_live_tiles && !hasAnyAvailable(game)) {
    st.rounds.pop();
    endGame(game, "too_thin");
    return;
  }
  for (const x of st.slots) if (isLiveish(x)) noteSeen(game, x);
  st.events.push({ kind: "round_start", round: r });
}

function endRound(game: Game) {
  const st = game.state;
  const r = st.round;
  const rs = st.rounds[r];
  const liveMatch = st.slots.some((x) => isLiveish(x) && x.wordId !== null && matches(game, x.wordId, r));
  if (!liveMatch && rs.expiredMatches === 0 && rs.found.length > 0) {
    rs.cleared = true;
    rs.points += game.settings.round_clear_bonus;
    st.score += game.settings.round_clear_bonus;
    st.events.push({ kind: "round_clear", round: r, points: game.settings.round_clear_bonus });
  }
  st.events.push({ kind: "round_end", round: r });
  if (r + 1 >= game.puzzle.rounds.length) {
    endGame(game, "complete");
    return;
  }
  st.phase = "intermission";
  st.phaseLeftMs = game.settings.round_intermission_ms;
  if (st.phaseLeftMs <= 0) startRound(game, r + 1);
}

function endGame(game: Game, reason: EndReason) {
  const st = game.state;
  st.phase = "over";
  st.endReason = reason;
  st.events.push({ kind: "game_over" });
}

export function quit(game: Game) {
  if (game.state.phase !== "over") endGame(game, "quit");
}

/** Apply a tap at the current tick. Returns true if it did anything. */
export function tap(game: Game, slotIndex: number): boolean {
  const st = game.state;
  const s = game.settings;
  if (st.phase !== "round") return false;
  const slot = st.slots[slotIndex];
  if (!slot || slot.state !== "live" || slot.wordId === null) return false;
  st.taps.push({ tick: st.tick, slot: slotIndex });
  const id = slot.wordId;
  const rs = st.rounds[st.round];
  if (matches(game, id, st.round)) {
    const dur = roundDurationMs(game, st.round);
    const left = Math.max(0, dur - st.roundElapsedMs);
    const speed = s.speed_bonus_max * (left / dur);
    const points = Math.round((s.points_correct + speed) * st.multiplier);
    st.score += points;
    rs.points += points;
    st.multiplier = r3(Math.min(s.streak_max, st.multiplier + s.streak_step));
    st.streak++;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    st.correctTaps++;
    st.retired[id] = true;
    rs.found.push(id);
    st.slots[slotIndex] = { ...slot, state: "correct", stateMs: 0 };
    st.events.push({ kind: "correct", slot: slotIndex, points });
  } else {
    const before = st.score;
    st.score = Math.max(0, st.score + s.points_incorrect);
    rs.points += st.score - before;
    st.multiplier = 1;
    st.streak = 0;
    st.wrongTaps++;
    rs.wrong++;
    rs.wrongIds.push(id);
    st.slots[slotIndex] = { ...slot, state: "wrong", stateMs: 0 };
    st.events.push({ kind: "wrong", slot: slotIndex, points: s.points_incorrect });
  }
  return true;
}

/** Advance one tick. */
export function step(game: Game) {
  const st = game.state;
  const s = game.settings;
  if (st.phase === "over") return;
  st.tick++;
  const dt = TICK_MS;
  const decayRuns = s.tile_lifespan_s > 0 && (st.phase === "round" || !s.pause_decay_between_rounds);

  for (let i = 0; i < st.slots.length; i++) {
    const x = st.slots[i];
    x.stateMs += dt;
    switch (x.state) {
      case "appearing":
        if (decayRuns) x.ageMs += dt;
        if (x.stateMs >= s.appear_ms) {
          x.state = "live";
          x.stateMs = 0;
        }
        break;
      case "live":
        if (decayRuns) x.ageMs += dt;
        if (x.lifespanMs > 0 && x.ageMs >= x.lifespanMs) {
          if (st.phase === "round" && matches(game, x.wordId!, st.round)) st.rounds[st.round].expiredMatches++;
          x.state = "expired";
          x.stateMs = 0;
        }
        break;
      case "correct":
      case "wrong":
      case "expired": {
        const fade = x.state === "correct" ? s.correct_fade_ms : x.state === "wrong" ? s.incorrect_fade_ms : s.expire_fade_ms;
        if (x.stateMs >= fade) {
          if (x.state !== "correct") releaseWord(game, x.wordId!);
          st.slots[i] = emptySlot(s.refill_delay_ms);
        }
        break;
      }
      case "empty":
        if (x.stateMs >= 0 && st.phase === "round") {
          const id = drawNext(game);
          if (id !== null) {
            st.slots[i] = placeTile(game, id);
            noteSeen(game, st.slots[i]);
          }
        }
        break;
    }
  }

  if (st.phase === "intermission") {
    st.phaseLeftMs -= dt;
    if (st.phaseLeftMs <= 0) startRound(game, st.round + 1);
    return;
  }

  // Round
  st.roundElapsedMs += dt;
  st.phaseLeftMs = roundDurationMs(game, st.round) - st.roundElapsedMs;
  for (const x of st.slots) if (x.state === "live") noteSeen(game, x);
  if (st.phaseLeftMs <= 0) {
    endRound(game);
    return;
  }
  // Early end: everything settled and nothing live matches.
  const settled = st.slots.every((x) => x.state === "live" || (x.state === "empty" && !hasAnyAvailable(game)));
  const liveMatch = st.slots.some((x) => x.state === "live" && matches(game, x.wordId!, st.round));
  if (settled && !liveMatch) endRound(game);
}

/** Replay a tap log from scratch. Used by the server to check a reported score. */
export function replay(puzzle: PuzzleContent, settings: GameplaySettings, taps: TapRecord[], endTick?: number): GameState {
  const g = newGame(puzzle, settings);
  let ti = 0;
  const limit = endTick ?? Number.MAX_SAFE_INTEGER;
  // Hard cap on simulated time: 30 rounds of 60s plus intermissions.
  const cap = Math.ceil((puzzle.rounds.length * 70_000) / TICK_MS) + 1000;
  while (g.state.phase !== "over" && g.state.tick < Math.min(limit, cap)) {
    while (ti < taps.length && taps[ti].tick <= g.state.tick) tap(g, taps[ti++].slot);
    step(g);
  }
  if (g.state.phase !== "over") quit(g);
  return g.state;
}

/** Opacity of a tile for display, following the decay rules. */
export function tileOpacity(game: Game, x: Slot): number {
  const s = game.settings;
  switch (x.state) {
    case "empty":
      return 0;
    case "appearing":
      return Math.min(1, x.stateMs / Math.max(1, s.appear_ms)) * decayOpacity(s, x);
    case "live":
      return decayOpacity(s, x);
    case "correct":
      return Math.max(0, 1 - x.stateMs / s.correct_fade_ms);
    case "wrong":
      return Math.max(0, 1 - x.stateMs / s.incorrect_fade_ms);
    case "expired":
      return s.decay_min_opacity * Math.max(0, 1 - x.stateMs / s.expire_fade_ms);
  }
}

function decayOpacity(s: GameplaySettings, x: Slot): number {
  if (!x.lifespanMs) return 1;
  const frac = x.ageMs / x.lifespanMs;
  const start = s.decay_visual_start_pct / 100;
  if (frac <= start) return 1;
  const k = Math.min(1, (frac - start) / Math.max(0.0001, 1 - start));
  return 1 - k * (1 - s.decay_min_opacity);
}
