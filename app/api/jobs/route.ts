import { NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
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
  const now = Date.now();
  return NextResponse.json({
    now,
    jobs: rows.map((j) => ({
      ...j,
      // A running job with no update for 15 minutes reads as failed.
      status: j.status === "running" && now - j.updatedAt.getTime() > 15 * 60_000 ? "stale" : j.status,
    })),
  });
}
