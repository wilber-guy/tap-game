// Applies waiting migrations, then seeds the hand-written test puzzles into an
// empty database. Runs before every Vercel build (see vercel.json).
//
// Production guard: on a production build, a waiting migration whose SQL
// drops, truncates, deletes, updates, renames or changes a type blocks the
// deploy unless the file has a "-- owner-approved: <why>" line.

import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { layoutPuzzle } from "../lib/puzzles/layout.ts";
import { parseSeed, SEED_PUZZLES } from "../lib/puzzles/seed-data.ts";
import { validatePuzzle } from "../lib/puzzles/validate.ts";
import { CREATION_DEFS, type CreationSettings, GAMEPLAY_DEFS, type GameplaySettings, parseLenient } from "../lib/settings-defs.ts";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.log("migrate: no DATABASE_URL, skipping migrations.");
  process.exit(0);
}

const folder = new URL("../lib/db/migrations/", import.meta.url).pathname;
const journal = JSON.parse(readFileSync(folder + "meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

async function appliedCount(): Promise<number> {
  try {
    const rows = await sql`select count(*)::int as n from drizzle.__drizzle_migrations`;
    return rows[0].n as number;
  } catch {
    return 0;
  }
}

const DESTRUCTIVE = /\b(drop|truncate|delete|update|rename)\b|alter\s+column\s+\S+\s+(set\s+data\s+)?type/i;

const FK_ACTION = /\bon\s+(delete|update)\s+(no\s+action|cascade|restrict|set\s+null|set\s+default)\b/gi;

async function main() {
  const done = await appliedCount();
  const waiting = journal.entries.slice(done);
  if (process.env.VERCEL_ENV === "production") {
    for (const e of waiting) {
      // Foreign key clauses like "ON DELETE no action" are not destructive.
      const body = readFileSync(folder + e.tag + ".sql", "utf8").replace(FK_ACTION, "");
      if (DESTRUCTIVE.test(body) && !/--\s*owner-approved:/i.test(body)) {
        console.error(`migrate: ${e.tag} looks destructive and has no "-- owner-approved:" line. Nothing was applied.`);
        process.exit(1);
      }
    }
  }
  await migrate(drizzle(sql), { migrationsFolder: folder });
  console.log(`migrate: ${waiting.length} migration(s) applied.`);

  if (process.env.SEED_TEST_PUZZLES !== "0") {
    // Seed puzzles follow the admin's saved settings, so a deploy never undoes a grid change.
    const stored = Object.fromEntries((await sql`select key, value from settings`).map((r) => [r.key, r.value]));
    const creation = parseLenient<CreationSettings>(CREATION_DEFS, stored.creation);
    const gameplay = parseLenient<GameplaySettings>(GAMEPLAY_DEFS, stored.gameplay);
    const [{ n }] = await sql`select count(*)::int as n from puzzles`;
    if (n === 0) {
      for (const s of SEED_PUZZLES) {
        const content = layoutPuzzle(parseSeed(s.text), creation.grid_rows, creation.grid_cols, s.date);
        const v = validatePuzzle(content, gameplay, creation);
        const [p] = await sql`
          insert into puzzles (status, target_date, theme, notes, source, content, problems, warnings)
          values ('published', ${s.date}, ${s.theme}, 'Hand-written test puzzle.', 'seed',
                  ${JSON.stringify(content)}::jsonb, ${JSON.stringify(v.problems)}::jsonb, ${JSON.stringify(v.warnings)}::jsonb)
          returning id`;
        await sql`insert into schedule (day, puzzle_id, filled_by) values (${s.date}, ${p.id}, 'admin') on conflict do nothing`;
      }
      console.log(`migrate: seeded ${SEED_PUZZLES.length} test puzzles.`);
    } else {
      // Keep untouched test puzzles in step with the seed file: a seed puzzle whose
      // grid size or categories no longer match is laid out again. Puzzles edited
      // in the admin panel switch to source "manual" and are left alone.
      let n = 0;
      for (const s of SEED_PUZZLES) {
        const content = layoutPuzzle(parseSeed(s.text), creation.grid_rows, creation.grid_cols, s.date);
        const shape = (c: { rows: number; cols: number; rounds: { category: string }[] }) =>
          `${c.rows}x${c.cols}:${c.rounds.map((r) => r.category).join("|")}`;
        const rows = await sql`select id, content from puzzles where source = 'seed' and target_date = ${s.date}`;
        for (const r of rows) {
          if (shape(r.content) === shape(content)) continue;
          const v = validatePuzzle(content, gameplay, creation);
          await sql`
            update puzzles set theme = ${s.theme}, content = ${JSON.stringify(content)}::jsonb,
              problems = ${JSON.stringify(v.problems)}::jsonb, warnings = ${JSON.stringify(v.warnings)}::jsonb, updated_at = now()
            where id = ${r.id}`;
          n++;
        }
      }
      if (n) console.log(`migrate: refreshed ${n} test puzzle(s) from the seed file.`);
    }
  }
  await sql.end();
}

main().catch(async (e) => {
  console.error("migrate failed:", e);
  await sql.end();
  process.exit(1);
});
