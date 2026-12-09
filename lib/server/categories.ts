import "server-only";
import { sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import type { CategoryUse } from "../puzzles/categories.ts";
import { addDays } from "../time.ts";

/**
 * Categories used within `days` of `ref`, read from the puzzles themselves:
 * any puzzle that ran or is scheduled in that window, plus every puzzle in the
 * pipeline (draft, accepted, scheduled) made for a nearby date or created in
 * the last `days` days, so queued drafts count too.
 */
export async function recentCategoryUses(ref: string, days: number): Promise<CategoryUse[]> {
  if (days <= 0) return [];
  const from = addDays(ref, -days);
  const to = addDays(ref, days);
  const rows = (await db().execute(sql`
    select r->>'category' as label,
      coalesce((select max(s.day) from schedule s where s.puzzle_id = p.id and s.day between ${from}::date and ${to}::date), p.target_date, p.created_at::date)::text as day,
      p.id as puzzle_id, p.status
    from puzzles p cross join lateral jsonb_array_elements(p.content->'rounds') r
    where p.target_date between ${from}::date and ${to}::date
      or p.created_at > now() - make_interval(days => ${days}::int)
      or exists (select 1 from schedule s where s.puzzle_id = p.id and s.day between ${from}::date and ${to}::date)
    order by day desc`)) as unknown as { label: string; day: string; puzzle_id: number; status: string }[];
  return rows.filter((r) => r.label).map((r) => ({ label: r.label, day: r.day, puzzleId: r.puzzle_id, status: r.status }));
}
