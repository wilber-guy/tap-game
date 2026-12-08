import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { playStatus } from "@/lib/server/gate";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if ((await playStatus()) !== "allowed") return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const url = new URL(req.url);
  const puzzleId = Number(url.searchParams.get("puzzleId"));
  const playerId = url.searchParams.get("playerId") ?? "";
  if (!Number.isInteger(puzzleId)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const rows = (await db().execute(sql`
    select p.player_id, p.score, coalesce(nullif(pl.name, ''), 'Player ' || upper(substr(p.player_id, 1, 4))) as name,
           rank() over (order by p.score desc) as rank
    from plays p join players pl on pl.id = p.player_id
    where p.puzzle_id = ${puzzleId} and p.ranked
    order by p.score desc, p.created_at asc`)) as unknown as { player_id: string; score: number; name: string; rank: string | number }[];
  const all = rows.map((r) => ({ rank: Number(r.rank), name: r.name, score: r.score, you: r.player_id === playerId }));
  return NextResponse.json({ top: all.slice(0, 10), you: all.find((r) => r.you) ?? null, total: all.length });
}
