// Every tunable number from docs/game-design.md, with defaults, ranges and labels.
// Pure module: safe to import from the browser, the server and tests.

export type SettingKind = "int" | "float" | "bool" | "enum";

export interface SettingDef {
  key: string;
  group: string;
  kind: SettingKind;
  default: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  options?: readonly string[];
  help: string;
}

export const GAMEPLAY_DEFS = [
  { key: "round_duration_s", group: "Round", kind: "int", default: 25, min: 5, max: 60, help: "Length of each round, unless the round carries its own" },
  { key: "timer_warning_s", group: "Round", kind: "int", default: 5, min: 0, max: 60, help: "Seconds left when the bar turns red" },
  { key: "timer_warning_pulse", group: "Round", kind: "bool", default: true, help: "Bar pulses while red" },
  { key: "round_intermission_ms", group: "Round", kind: "int", default: 2200, min: 0, max: 5000, step: 100, help: "Pause between rounds while the category swaps" },
  { key: "refill_mode", group: "Board", kind: "enum", default: "continuous", options: ["continuous", "per_round"], help: "Continuous: refills run straight through the deck, so fast players see more words. Per round: refills stay within the current round's words" },
  { key: "min_matches_at_round_start", group: "Board", kind: "int", default: 4, min: 1, max: 10, help: "Matching tiles guaranteed when a round begins (top-up floor)" },
  { key: "min_live_tiles", group: "Board", kind: "int", default: 6, min: 0, max: 49, help: "Live-tile floor at round start; below it, with the deck spent, the game ends" },
  { key: "appear_ms", group: "Tiles", kind: "int", default: 250, min: 0, max: 1000, step: 50, help: "New-tile fade-in time" },
  { key: "correct_fade_ms", group: "Tiles", kind: "int", default: 400, min: 100, max: 2000, step: 50, help: "Fade-out after a correct tap" },
  { key: "incorrect_fade_ms", group: "Tiles", kind: "int", default: 1500, min: 200, max: 5000, step: 50, help: "Fade-out after a wrong tap" },
  { key: "expire_fade_ms", group: "Tiles", kind: "int", default: 600, min: 100, max: 2000, step: 50, help: "Final fade when a tile's lifespan ends" },
  { key: "refill_delay_ms", group: "Tiles", kind: "int", default: 1000, min: 0, max: 5000, step: 100, help: "Empty-slot time before a new word appears" },
  { key: "tile_lifespan_s", group: "Decay", kind: "int", default: 30, min: 0, max: 180, help: "How long an untouched tile stays (0 turns decay off)" },
  { key: "tile_lifespan_jitter_pct", group: "Decay", kind: "int", default: 25, min: 0, max: 50, help: "Spread on each tile's lifespan, fixed per puzzle" },
  { key: "decay_visual_start_pct", group: "Decay", kind: "int", default: 50, min: 0, max: 100, help: "Share of lifespan spent at full opacity before dimming" },
  { key: "decay_min_opacity", group: "Decay", kind: "float", default: 0.4, min: 0.1, max: 1, step: 0.05, help: "Opacity just before a tile expires" },
  { key: "pause_decay_between_rounds", group: "Decay", kind: "bool", default: true, help: "Freeze lifespans during intermission" },
  { key: "points_correct", group: "Scoring", kind: "int", default: 100, min: 0, max: 1000, help: "Base points per correct tap" },
  { key: "points_incorrect", group: "Scoring", kind: "int", default: -50, min: -1000, max: 0, help: "Points per wrong tap" },
  { key: "speed_bonus_max", group: "Scoring", kind: "int", default: 50, min: 0, max: 500, help: "Max bonus for tapping early in a round" },
  { key: "streak_step", group: "Scoring", kind: "float", default: 0.1, min: 0, max: 1, step: 0.05, help: "Multiplier gained per consecutive correct tap" },
  { key: "streak_max", group: "Scoring", kind: "float", default: 2.0, min: 1, max: 5, step: 0.1, help: "Multiplier cap" },
  { key: "round_clear_bonus", group: "Scoring", kind: "int", default: 200, min: 0, max: 2000, help: "Bonus for a round clear" },
  { key: "accept_threshold", group: "Matching", kind: "float", default: 0.4, min: 0, max: 1, step: 0.05, help: "Fit score at or above which a tap is correct. Lower is more generous" },
  { key: "reject_ceiling", group: "Matching", kind: "float", default: 0.15, min: 0, max: 1, step: 0.05, help: "Fit score at or below which a word is clearly wrong. Words in between are kept out of puzzles" },
  { key: "sound_volume", group: "Feedback", kind: "int", default: 60, min: 0, max: 100, step: 5, help: "Game sound volume. Players can still mute on their own device" },
  { key: "warning_ticks", group: "Feedback", kind: "bool", default: true, help: "A clock tick that speeds up while the timer bar is red" },
  { key: "streak_callout_every", group: "Feedback", kind: "int", default: 5, min: 0, max: 50, help: "Celebrate every this many correct taps in a row, and at the multiplier cap (0 turns call-outs off)" },
  { key: "streak_break_min", group: "Feedback", kind: "int", default: 3, min: 1, max: 50, help: "Shortest streak that shows a breaking multiplier when lost" },
  { key: "confetti_pieces", group: "Feedback", kind: "int", default: 40, min: 0, max: 150, help: "Confetti burst on a round clear (0 turns it off)" },
  { key: "score_countup_ms", group: "Feedback", kind: "int", default: 500, min: 0, max: 2000, step: 50, help: "Time for the score to count up to its new value" },
] as const satisfies readonly SettingDef[];

export const CREATION_DEFS = [
  { key: "grid_rows", group: "Structure", kind: "int", default: 7, min: 4, max: 8, help: "Rows in the grid. Changing the grid re-lays out today's, future and draft puzzles; past puzzles keep theirs" },
  { key: "grid_cols", group: "Structure", kind: "int", default: 3, min: 3, max: 4, help: "Columns in the grid" },
  { key: "rounds_per_puzzle", group: "Structure", kind: "int", default: 4, min: 1, max: 30, help: "Categories in a puzzle" },
  { key: "round_deck_size", group: "Structure", kind: "int", default: 12, min: 0, max: 40, help: "Deck words added per round" },
  { key: "matches_per_round", group: "Content", kind: "int", default: 8, min: 3, max: 25, help: "Minimum words that fit each category" },
  { key: "tricky_words_per_puzzle", group: "Content", kind: "int", default: 3, min: 0, max: 10, help: "Minimum two-meaning words that are correct for more than one category" },
  { key: "category_cooldown_days", group: "Reuse", kind: "int", default: 14, min: 0, max: 90, help: "Days before a category can repeat" },
  { key: "category_new_words_pct", group: "Reuse", kind: "int", default: 30, min: 0, max: 100, help: "Share of a returning category's words that must be new to it" },
  { key: "word_cooldown_days", group: "Reuse", kind: "int", default: 0, min: 0, max: 30, help: "Days before a word can repeat" },
  { key: "puzzle_buffer_days", group: "Pipeline", kind: "int", default: 14, min: 1, max: 60, help: "Future dates the creator keeps drafted" },
  { key: "fallback_order", group: "Pipeline", kind: "enum", default: "unrun_first", options: ["unrun_first", "rerun_first"], help: "When a day arrives with nothing scheduled, an accepted puzzle fills it. Unrun first: an accepted puzzle that has never run, else the one that ran longest ago. Rerun first: the reverse. Drafts never run on their own" },
] as const satisfies readonly SettingDef[];

type DefValue<D> = D extends { kind: "bool" } ? boolean : D extends { kind: "enum"; options: readonly (infer O)[] } ? O : number;
type FromDefs<T extends readonly SettingDef[]> = { -readonly [D in T[number] as D["key"]]: DefValue<D> };

export type GameplaySettings = FromDefs<typeof GAMEPLAY_DEFS>;
export type CreationSettings = FromDefs<typeof CREATION_DEFS>;

function defaultsOf<T>(defs: readonly SettingDef[]): T {
  return Object.fromEntries(defs.map((d) => [d.key, d.default])) as T;
}

export const DEFAULT_GAMEPLAY = defaultsOf<GameplaySettings>(GAMEPLAY_DEFS);
export const DEFAULT_CREATION = defaultsOf<CreationSettings>(CREATION_DEFS);

/** Parse one value against its def. Returns undefined if invalid. */
function parseOne(def: SettingDef, raw: unknown): number | boolean | string | undefined {
  switch (def.kind) {
    case "bool":
      if (typeof raw === "boolean") return raw;
      if (raw === "true" || raw === "on") return true;
      if (raw === "false" || raw === "off") return false;
      return undefined;
    case "enum":
      return typeof raw === "string" && def.options!.includes(raw) ? raw : undefined;
    case "int":
    case "float": {
      const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
      if (!Number.isFinite(n)) return undefined;
      if (def.kind === "int" && !Number.isInteger(n)) return undefined;
      if (def.min !== undefined && n < def.min) return undefined;
      if (def.max !== undefined && n > def.max) return undefined;
      return n;
    }
  }
}

/** Lenient: fills any missing or bad field from defaults. Used when reading stored values. */
export function parseLenient<T>(defs: readonly SettingDef[], raw: unknown): T {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const d of defs) {
    const v = parseOne(d, obj[d.key]);
    out[d.key] = v === undefined ? d.default : v;
  }
  return out as T;
}

/** Strict: returns problems for each bad field. Used when the admin saves. */
export function parseStrict<T>(defs: readonly SettingDef[], raw: Record<string, unknown>): { value?: T; problems: string[] } {
  const problems: string[] = [];
  const out: Record<string, unknown> = {};
  for (const d of defs) {
    const v = parseOne(d, raw[d.key]);
    if (v === undefined) {
      if (d.kind === "bool") problems.push(`${d.key}: pick on or off.`);
      else if (d.kind === "enum") problems.push(`${d.key}: pick one of ${d.options!.join(", ")}.`);
      else problems.push(`${d.key}: enter a ${d.kind === "int" ? "whole number" : "number"} from ${d.min} to ${d.max}.`);
    } else out[d.key] = v;
  }
  return problems.length ? { problems } : { value: out as T, problems };
}

/** Cross-field rules from the design doc. */
export function crossCheck(g: GameplaySettings, c: CreationSettings): string[] {
  const p: string[] = [];
  if (!(g.timer_warning_s < g.round_duration_s)) p.push("timer_warning_s must be below round_duration_s.");
  if (!(g.incorrect_fade_ms > g.correct_fade_ms)) p.push("incorrect_fade_ms must be above correct_fade_ms.");
  if (!(g.reject_ceiling <= g.accept_threshold)) p.push("reject_ceiling must be at or below accept_threshold.");
  if (!(c.matches_per_round >= g.min_matches_at_round_start)) p.push("matches_per_round must be at least min_matches_at_round_start.");
  if (g.min_live_tiles > c.grid_rows * c.grid_cols) p.push("min_live_tiles cannot exceed the grid size.");
  return p;
}

// Site settings: toggles that are not game rules.
export interface SiteSettings {
  open_puzzles: boolean;
  draft_model: string;
  draft_effort: "low" | "medium" | "high";
}

export const DEFAULT_SITE: SiteSettings = {
  open_puzzles: false,
  draft_model: "claude-haiku-5-5",
  draft_effort: "low",
};

export const DRAFT_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export const DRAFT_EFFORTS = ["low", "medium", "high"] as const;

export function parseSite(raw: unknown): SiteSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    open_puzzles: typeof o.open_puzzles === "boolean" ? o.open_puzzles : DEFAULT_SITE.open_puzzles,
    draft_model: typeof o.draft_model === "string" && (DRAFT_MODELS as readonly string[]).includes(o.draft_model) ? o.draft_model : DEFAULT_SITE.draft_model,
    draft_effort: typeof o.draft_effort === "string" && (DRAFT_EFFORTS as readonly string[]).includes(o.draft_effort) ? (o.draft_effort as SiteSettings["draft_effort"]) : DEFAULT_SITE.draft_effort,
  };
}
