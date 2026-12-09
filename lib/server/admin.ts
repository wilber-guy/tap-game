import "server-only";
import { sql } from "drizzle-orm";
import { db } from "../db/client.ts";

type Row = Record<string, unknown>;
const q = async <T extends Row>(query: ReturnType<typeof sql>) => (await db().execute(query)) as unknown as T[];

/** Days start at midnight US Eastern. */
const etDay = (col: string) => sql.raw(`(${col} at time zone 'America/New_York')::date`);
const todayEt = sql.raw(`(now() at time zone 'America/New_York')::date`);

export async function spendToday() {
  const [r] = await q<{ usd: string; calls: number }>(sql`
    select coalesce(sum(usd),0)::text as usd, count(*)::int as calls from usage_ledger where ${etDay("at")} = ${todayEt}`);
  return { usd: Number(r.usd), calls: r.calls };
}

export async function costSummary() {
  const [tiles] = await q<{ today: string; today_n: number; week: string; week_n: number; all: string; all_n: number }>(sql`
    select
      coalesce(sum(usd) filter (where ${etDay("at")} = ${todayEt}),0)::text as today,
      (count(*) filter (where ${etDay("at")} = ${todayEt}))::int as today_n,
      coalesce(sum(usd) filter (where ${etDay("at")} > ${todayEt} - 7),0)::text as week,
      (count(*) filter (where ${etDay("at")} > ${todayEt} - 7))::int as week_n,
      coalesce(sum(usd),0)::text as all, count(*)::int as all_n
    from usage_ledger`);
  const perDay = await q<{ day: string; usd: string }>(sql`
    select d::date::text as day, coalesce((select sum(usd) from usage_ledger where ${etDay("at")} = d::date),0)::text as usd
    from generate_series(${todayEt} - 13, ${todayEt}, interval '1 day') d order by d`);
  const byPurpose = await q<{ purpose: string; usd: string; n: number }>(sql`
    select purpose, sum(usd)::text as usd, count(*)::int as n from usage_ledger group by purpose order by sum(usd) desc`);
  const byModel = await q<{ model: string; usd: string; n: number; input: number; output: number }>(sql`
    select model, sum(usd)::text as usd, count(*)::int as n, sum(input_tokens)::int as input, sum(output_tokens)::int as output
    from usage_ledger group by model order by sum(usd) desc`);
  return { tiles, perDay, byPurpose, byModel };
}

export interface PuzzleFilters {
  status?: string;
  /** Matches theme, notes, a category or a word, or "#12" / "12" for an id. */
  q?: string;
  /** Made-for date or any run date on or after this day. */
  from?: string;
  /** ...and on or before this day. */
  to?: string;
  checks?: "passes" | "problems";
  source?: string;
  ran?: "yes" | "no";
  sort?: "newest" | "oldest" | "date" | "plays";
}

export type PuzzleListRow = {
  id: number;
  status: string;
  target_date: string | null;
  theme: string;
  source: string;
  problems: number;
  warnings: number;
  rounds: number;
  words: number;
  categories: string[] | null;
  days: string[] | null;
  plays: number;
  created_at: string;
};

export async function puzzleList(f: PuzzleFilters = {}) {
  const where = [sql`true`];
  if (f.status) where.push(sql`p.status = ${f.status}`);
  if (f.checks === "passes") where.push(sql`jsonb_array_length(p.problems) = 0`);
  if (f.checks === "problems") where.push(sql`jsonb_array_length(p.problems) > 0`);
  if (f.source) where.push(sql`p.source = ${f.source}`);
  if (f.ran === "yes") where.push(sql`exists (select 1 from schedule s where s.puzzle_id = p.id and s.day <= ${todayEt})`);
  if (f.ran === "no") where.push(sql`not exists (select 1 from schedule s where s.puzzle_id = p.id and s.day <= ${todayEt})`);
  if (f.from || f.to) {
    const from = f.from ?? "0001-01-01";
    const to = f.to ?? "9999-12-31";
    where.push(sql`(p.target_date between ${from}::date and ${to}::date
      or exists (select 1 from schedule s where s.puzzle_id = p.id and s.day between ${from}::date and ${to}::date))`);
  }
  const text = f.q?.trim();
  if (text) {
    const id = /^#?(\d+)$/.exec(text);
    const like = `%${text.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    where.push(sql`(${id ? sql`p.id = ${Number(id[1])} or ` : sql``}p.theme ilike ${like} or p.notes ilike ${like}
      or exists (select 1 from jsonb_array_elements(p.content->'rounds') r where r->>'category' ilike ${like})
      or exists (select 1 from jsonb_array_elements(p.content->'words') w where w->>'text' ilike ${like}))`);
  }
  const order = {
    newest: sql`p.id desc`,
    oldest: sql`p.id asc`,
    date: sql`coalesce((select max(s.day) from schedule s where s.puzzle_id = p.id), p.target_date) desc nulls last, p.id desc`,
    plays: sql`plays desc, p.id desc`,
  }[f.sort ?? "newest"];
  return q<PuzzleListRow>(sql`
    select p.id, p.status, p.target_date::text, p.theme, p.source,
      jsonb_array_length(p.problems)::int as problems, jsonb_array_length(p.warnings)::int as warnings,
      jsonb_array_length(p.content->'rounds')::int as rounds, jsonb_array_length(p.content->'words')::int as words,
      (select array_agg(r->>'category') from jsonb_array_elements(p.content->'rounds') r) as categories,
      (select array_agg(s.day::text order by s.day) from schedule s where s.puzzle_id = p.id) as days,
      (select count(*)::int from plays pl where pl.puzzle_id = p.id and not pl.admin) as plays,
      p.created_at::text
    from puzzles p where ${sql.join(where, sql` and `)} order by ${order} limit 500`);
}

export async function statusCounts() {
  const rows = await q<{ status: string; n: number }>(sql`select status, count(*)::int as n from puzzles group by status`);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}

export async function puzzleSources() {
  const rows = await q<{ source: string }>(sql`select distinct source from puzzles order by source`);
  return rows.map((r) => r.source);
}

/** Each date in a range with what runs on it. */
export async function scheduleDays(from: string, to: string) {
  return q<{ day: string; puzzle_id: number | null; filled_by: string | null; theme: string | null; status: string | null; plays: number }>(sql`
    select d::date::text as day, s.puzzle_id, s.filled_by, p.theme, p.status,
      (select count(*)::int from plays pl where pl.day = d::date and not pl.admin) as plays
    from generate_series(${from}::date, ${to}::date, interval '1 day') d
    left join schedule s on s.day = d::date
    left join puzzles p on p.id = s.puzzle_id
    order by d`);
}

/** Accepted and scheduled puzzles with their run history. */
export async function schedulePool() {
  return q<{
    id: number;
    status: string;
    theme: string;
    target_date: string | null;
    problems: number;
    runs: number;
    last_run: string | null;
    next_run: string | null;
  }>(sql`
    select p.id, p.status, p.theme, p.target_date::text, jsonb_array_length(p.problems)::int as problems,
      (select count(*)::int from schedule s where s.puzzle_id = p.id and s.day <= ${todayEt}) as runs,
      (select max(s.day)::text from schedule s where s.puzzle_id = p.id and s.day <= ${todayEt}) as last_run,
      (select min(s.day)::text from schedule s where s.puzzle_id = p.id and s.day >= ${todayEt}) as next_run
    from puzzles p where p.status in ('accepted', 'scheduled')
    order by p.status desc, next_run nulls last, last_run nulls first, p.id`);
}

export async function playerList() {
  return q<{ id: string; name: string | null; first_seen: string; last_seen: string; plays: number; ranked: number; best: number | null; avg: number | null }>(sql`
    select pl.id, pl.name, pl.first_seen::text, pl.last_seen::text,
      count(p.id)::int as plays, count(p.id) filter (where p.ranked)::int as ranked,
      max(p.score) as best, round(avg(p.score) filter (where p.ranked))::int as avg
    from players pl left join plays p on p.player_id = pl.id
    group by pl.id order by pl.last_seen desc limit 200`);
}

export async function puzzleStats(id: number) {
  const [s] = await q<{ ranked: number; practice: number; admin: number; avg: number | null; best: number | null; verified: number; complete: number }>(sql`
    select count(*) filter (where ranked)::int as ranked, count(*) filter (where not ranked and not admin)::int as practice,
      count(*) filter (where admin)::int as admin,
      round(avg(score) filter (where ranked))::int as avg, max(score) filter (where ranked) as best,
      count(*) filter (where ranked and verified)::int as verified,
      count(*) filter (where ranked and end_reason = 'complete')::int as complete
    from plays where puzzle_id = ${id}`);
  return s;
}
