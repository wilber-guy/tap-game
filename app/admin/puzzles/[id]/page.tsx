import Link from "next/link";
import { notFound } from "next/navigation";
import AdminFrame from "@/components/admin/AdminFrame";
import ActionButton from "@/components/admin/ActionButton";
import PuzzleEditor from "@/components/admin/PuzzleEditor";
import ScheduleForm from "@/components/admin/ScheduleForm";
import { deletePuzzleAction, duplicatePuzzleAction, relayoutPuzzleAction, setStatusAction } from "@/app/admin/actions";
import { adminGate } from "@/lib/server/admin-gate";
import { puzzleStats } from "@/lib/server/admin";
import { getPuzzle, syncStatuses } from "@/lib/server/puzzles";
import { recentCategoryUses } from "@/lib/server/categories";
import { cooldownClashes } from "@/lib/puzzles/categories";
import { getSettings } from "@/lib/server/settings";
import { db } from "@/lib/db/client";
import { sql } from "drizzle-orm";
import { formatDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

export default async function PuzzlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const gate = await adminGate(`/admin/puzzles/${raw}`);
  if (gate) return gate;
  const id = Number(raw);
  if (!Number.isInteger(id)) notFound();
  await syncStatuses();
  const p = await getPuzzle(id);
  if (!p) notFound();
  const today = todayET();
  const [{ gameplay, creation }, stats, days] = await Promise.all([
    getSettings(),
    puzzleStats(id),
    db().execute(sql`select day::text as day, filled_by from schedule where puzzle_id = ${id} order by day`) as unknown as Promise<{ day: string; filled_by: string }[]>,
  ]);
  const clashes = cooldownClashes(
    p.content.rounds.map((r) => r.category),
    await recentCategoryUses(p.targetDate ?? today, creation.category_cooldown_days),
    p.id,
  );
  return (
    <AdminFrame tab="puzzles">
      <div className="actions">
        <h1 style={{ marginRight: "auto" }}>
          Puzzle #{p.id} <span className="muted" style={{ fontWeight: 400 }}>{p.theme}</span>
        </h1>
        <Link className="abtn quiet" href="/admin/puzzles">
          All puzzles
        </Link>
        <Link className="abtn" href={`/admin/puzzles/${p.id}/play`}>
          Playtest
        </Link>
      </div>

      <section className="acard">
        <div className="actions">
          <span className={`pill ${p.status}`}>{p.status}</span>
          <span>{p.targetDate ? `Made for ${formatDay(p.targetDate, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}` : "No date"}</span>
          <span className="muted">· {p.source}</span>
        </div>
        <ol className="cat-chips">
          {p.content.rounds.map((r, i) => (
            <li key={i}>
              <span>{i + 1}</span>
              {r.category || "Untitled"}
            </li>
          ))}
        </ol>
        <p style={{ margin: 0 }}>
          {days.length ? (
            <>
              {[
                ["Ran on", days.filter((d) => d.day < today)],
                ["Scheduled for", days.filter((d) => d.day >= today)],
              ]
                .filter(([, list]) => list.length)
                .map(([label, list]) => `${label} ${(list as typeof days).map((d) => `${formatDay(d.day)}${d.day === today ? " (today)" : ""}${d.filled_by !== "admin" ? ` (${d.filled_by})` : ""}`).join(", ")}.`)
                .join(" ")}
            </>
          ) : (
            <span className="muted">Not on any date yet.</span>
          )}{" "}
          {stats.ranked} ranked plays{stats.avg !== null ? `, average ${stats.avg}, best ${stats.best}` : ""}; {stats.practice} practice, {stats.admin} playtests.
        </p>
        {p.problems.length > 0 && (
          <>
            <strong className="bad">Fix before accepting</strong>
            <ul className="problems">
              {p.problems.slice(0, 30).map((x) => (
                <li key={x}>{x}</li>
              ))}
              {p.problems.length > 30 && <li>…and {p.problems.length - 30} more</li>}
            </ul>
          </>
        )}
        {clashes.length > 0 && (
          <ul className="warnings">
            {clashes.map((c) => (
              <li key={c.label}>
                Category &ldquo;{c.label}&rdquo; was also used within {creation.category_cooldown_days} days:{" "}
                <Link href={`/admin/puzzles/${c.use.puzzleId}`}>
                  #{c.use.puzzleId} &ldquo;{c.use.label}&rdquo; ({c.use.status}, {formatDay(c.use.day)})
                </Link>
                .
              </li>
            ))}
          </ul>
        )}
        {p.warnings.length > 0 && (
          <ul className="warnings">
            {p.warnings.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        <div className="actions">
          {p.status === "draft" && <ActionButton className="abtn small" run={setStatusAction.bind(null, id, "accepted")} label="Accept" />}
          {p.status !== "draft" && <ActionButton run={setStatusAction.bind(null, id, "draft")} label="Back to draft" confirm="Removes it from today and later dates. Sure?" />}
          <ScheduleForm id={id} defaultDay={p.targetDate && p.targetDate >= today ? p.targetDate : today} min={today} />
          <ActionButton run={relayoutPuzzleAction.bind(null, id)} label="New layout" confirm="Reshuffle board and deck?" />
          <ActionButton run={duplicatePuzzleAction.bind(null, id)} label="Duplicate" />
          <ActionButton className="abtn danger small" run={deletePuzzleAction.bind(null, id)} label="Delete" confirm="Delete for good?" />
        </div>
        {p.notes && <p className="muted small" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{p.notes}</p>}
      </section>

      <PuzzleEditor
        key={p.updatedAt.toISOString()}
        id={id}
        content={p.content}
        theme={p.theme}
        notes={p.notes}
        targetDate={p.targetDate}
        threshold={gameplay.accept_threshold}
        ceiling={gameplay.reject_ceiling}
        locked={false}
      />
    </AdminFrame>
  );
}
