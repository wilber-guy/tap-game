import { NextResponse } from "next/server";
import { desc, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { isAdmin } from "@/lib/server/gate";

export const dynamic = "force-dynamic";

/** Recent drafting jobs, for the Create page to poll. */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  const rows = await db()
    .select()
    .from(schema.jobs)
    .where(sql`not coalesce((${schema.jobs.progress}->>'dismissed')::boolean, false)`)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(20);
  // Categories of each finished draft's puzzle, so the Create page can show them.
  const ids = rows.map((j) => (j.result as { puzzleId?: number } | null)?.puzzleId).filter((x): x is number => Number.isInteger(x));
  const cats = new Map<number, string[]>();
  if (ids.length) {
    const ps = await db()
      .select({ id: schema.puzzles.id, content: schema.puzzles.content })
      .from(schema.puzzles)
      .where(inArray(schema.puzzles.id, ids));
    for (const p of ps) cats.set(p.id, p.content.rounds.map((r) => r.category));
  }
  const now = Date.now();
  return NextResponse.json({
    now,
    jobs: rows.map((j) => ({
      ...j,
      categories: cats.get((j.result as { puzzleId?: number } | null)?.puzzleId ?? -1) ?? null,
      // A running job with no update for 15 minutes reads as failed.
      status: j.status === "running" && now - j.updatedAt.getTime() > 15 * 60_000 ? "stale" : j.status,
    })),
  });
}
