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

export async function puzzleList() {
  return q<{
    id: number;
    status: string;
    target_date: string | null;
    theme: string;
    source: string;
    problems: number;
    warnings: number;
    rounds: number;
    words: number;
    days: string[] | null;
    plays: number;
    created_at: string;
  }>(sql`
    select p.id, p.status, p.target_date::text, p.theme, p.source,
      jsonb_array_length(p.problems)::int as problems, jsonb_array_length(p.warnings)::int as warnings,
      jsonb_array_length(p.content->'rounds')::int as rounds, jsonb_array_length(p.content->'words')::int as words,
      (select array_agg(s.day::text order by s.day) from schedule s where s.puzzle_id = p.id) as days,
      (select count(*)::int from plays pl where pl.puzzle_id = p.id and not pl.admin) as plays,
      p.created_at::text
    from puzzles p order by coalesce(p.target_date, p.created_at::date) desc, p.id desc`);
}

export async function upcoming(from: string, days: number) {
  return q<{ day: string; puzzle_id: number | null; filled_by: string | null; theme: string | null; candidates: { id: number; status: string; problems: number }[] | null }>(sql`
    select d::date::text as day, s.puzzle_id, s.filled_by, p.theme,
      (select jsonb_agg(jsonb_build_object('id', c.id, 'status', c.status, 'problems', jsonb_array_length(c.problems)) order by c.id)
         from puzzles c where c.target_date = d::date) as candidates
    from generate_series(${from}::date - 3, ${from}::date + ${days}::int, interval '1 day') d
    left join schedule s on s.day = d::date
    left join puzzles p on p.id = s.puzzle_id
    order by d`);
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
