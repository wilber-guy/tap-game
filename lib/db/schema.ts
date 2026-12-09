import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { PuzzleContent } from "../game/types.ts";

/** One row per settings group: "gameplay", "creation", "site". Parsed in code with defaults. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Shared vocabulary that grows as puzzles are made. Tracks reuse. */
export const words = pgTable(
  "words",
  {
    id: serial("id").primaryKey(),
    text: text("text").notNull(),
    lastUsed: date("last_used"),
    timesUsed: integer("times_used").notNull().default(0),
  },
  (t) => [uniqueIndex("words_text_lower").on(sql`lower(${t.text})`)],
);

/** A category and when it last ran, to enforce its cooldown. */
export const categories = pgTable(
  "categories",
  {
    id: serial("id").primaryKey(),
    label: text("label").notNull(),
    lastUsed: date("last_used"),
    timesUsed: integer("times_used").notNull().default(0),
    /** The matching words of its last run, for the "new words" rule. */
    lastWords: jsonb("last_words").$type<string[]>().notNull().default([]),
  },
  (t) => [uniqueIndex("categories_label_lower").on(sql`lower(${t.label})`)],
);

/**
 * draft: not reviewed yet; never runs on its own.
 * accepted: reviewed and in the pool; the fallback may run it.
 * scheduled: accepted and on the schedule for today or a later date.
 */
export type PuzzleStatus = "draft" | "accepted" | "scheduled";
export const PUZZLE_STATUSES = ["draft", "accepted", "scheduled"] as const;

/**
 * One puzzle. Self-contained: `content` holds its grid size, rounds and
 * categories, every word with its fit per round, the starting board and deck.
 */
export const puzzles = pgTable("puzzles", {
  id: serial("id").primaryKey(),
  status: text("status").$type<PuzzleStatus>().notNull().default("draft"),
  /** The date it was made for (drafts) or first ran on. */
  targetDate: date("target_date"),
  theme: text("theme").notNull().default(""),
  notes: text("notes").notNull().default(""),
  source: text("source").notNull().default("manual"),
  content: jsonb("content").$type<PuzzleContent>().notNull(),
  /** Problems found by validation when last saved; empty means it passed. */
  problems: jsonb("problems").$type<string[]>().notNull().default([]),
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Which puzzle runs on which date. A puzzle may run on several dates (reruns). */
export const schedule = pgTable(
  "schedule",
  {
    day: date("day").primaryKey(),
    puzzleId: integer("puzzle_id")
      .notNull()
      .references(() => puzzles.id),
    /** admin, fallback (an accepted puzzle that had not run) or rerun. Older rows may say auto-draft. */
    filledBy: text("filled_by").notNull().default("admin"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("schedule_puzzle").on(t.puzzleId)],
);

export const players = pgTable("players", {
  id: text("id").primaryKey(),
  name: text("name"),
  firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
});

export const plays = pgTable(
  "plays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id),
    puzzleId: integer("puzzle_id")
      .notNull()
      .references(() => puzzles.id),
    day: date("day"),
    /** The player's first play of this puzzle counts for the leaderboard; later ones are practice. */
    ranked: boolean("ranked").notNull(),
    admin: boolean("admin").notNull().default(false),
    score: integer("score").notNull(),
    roundsPlayed: integer("rounds_played").notNull(),
    correct: integer("correct").notNull(),
    wrong: integer("wrong").notNull(),
    bestStreak: integer("best_streak").notNull(),
    endReason: text("end_reason").notNull(),
    /** True when the server replayed the tap log and got the same score. */
    verified: boolean("verified").notNull().default(false),
    taps: jsonb("taps").notNull(),
    rounds: jsonb("rounds").notNull(),
    /** Full gameplay settings this game was played under. */
    rules: jsonb("rules").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("plays_puzzle_score").on(t.puzzleId, t.score),
    uniqueIndex("plays_one_ranked").on(t.playerId, t.puzzleId).where(sql`${t.ranked}`),
  ],
);

/** One row per paid model call. Insert only. */
export const usageLedger = pgTable(
  "usage_ledger",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    purpose: text("purpose").notNull(),
    puzzleId: integer("puzzle_id"),
    jobId: uuid("job_id"),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    usd: numeric("usd", { precision: 12, scale: 6 }).notNull().default("0"),
    ms: integer("ms").notNull().default(0),
  },
  (t) => [index("usage_ledger_at").on(t.at)],
);

/** Long admin tasks (AI drafting) with progress. */
export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("running"),
  input: jsonb("input").notNull().default({}),
  progress: jsonb("progress").notNull().default({}),
  result: jsonb("result"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});
