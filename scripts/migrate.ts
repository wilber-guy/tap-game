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
import { DEFAULT_CREATION, DEFAULT_GAMEPLAY } from "../lib/settings-defs.ts";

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
    const [{ n }] = await sql`select count(*)::int as n from puzzles`;
    if (n === 0) {
      for (const s of SEED_PUZZLES) {
        const content = layoutPuzzle(parseSeed(s.text), DEFAULT_CREATION.grid_rows, DEFAULT_CREATION.grid_cols, s.date);
        const v = validatePuzzle(content, DEFAULT_GAMEPLAY, DEFAULT_CREATION);
        const [p] = await sql`
          insert into puzzles (status, target_date, theme, notes, source, content, problems, warnings)
          values ('published', ${s.date}, ${s.theme}, 'Hand-written test puzzle.', 'seed',
                  ${JSON.stringify(content)}::jsonb, ${JSON.stringify(v.problems)}::jsonb, ${JSON.stringify(v.warnings)}::jsonb)
          returning id`;
        await sql`insert into schedule (day, puzzle_id, filled_by) values (${s.date}, ${p.id}, 'admin') on conflict do nothing`;
      }
      console.log(`migrate: seeded ${SEED_PUZZLES.length} test puzzles.`);
    }
  }
  await sql.end();
}

main().catch(async (e) => {
  console.error("migrate failed:", e);
  await sql.end();
  process.exit(1);
});
