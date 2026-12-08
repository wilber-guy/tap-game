import Link from "next/link";
import AdminFrame from "@/components/admin/AdminFrame";
import ActionButton from "@/components/admin/ActionButton";
import { newBlankPuzzleAction, unscheduleDayAction } from "@/app/admin/actions";
import { adminGate } from "@/lib/server/admin-gate";
import { puzzleList, upcoming } from "@/lib/server/admin";
import { formatDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

export default async function PuzzlesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const gate = await adminGate("/admin/puzzles");
  if (gate) return gate;
  const { status } = await searchParams;
  const today = todayET();
  const [list, days] = await Promise.all([puzzleList(), upcoming(today, 14)]);
  const shown = status ? list.filter((p) => p.status === status) : list;
  return (
    <AdminFrame tab="puzzles">
      <h1>Puzzles</h1>
      <p className="admin-lead">Drafts are made in Create, reviewed here, approved for a date, and go live on that date.</p>

      <section className="acard">
        <h2>Schedule</h2>
        <p className="muted" style={{ margin: 0 }}>
          A date with nothing scheduled is filled when its first player arrives: an approved puzzle for that date, else the newest draft that passes every check, else a rerun of the least recently played puzzle.
        </p>
        <div className="table-wrap">
          <table className="atable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Running</th>
                <th>Waiting for this date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <td>
                    {d.day === today ? <strong>Today</strong> : formatDay(d.day)} <span className="muted small">{d.day}</span>
                  </td>
                  <td>
                    {d.puzzle_id ? (
                      <>
                        <Link href={`/admin/puzzles/${d.puzzle_id}`}>#{d.puzzle_id} {d.theme}</Link>
                        {d.filled_by !== "admin" && <span className="pill draft"> {d.filled_by}</span>}
                      </>
                    ) : (
                      <span className="muted">{d.day < today ? "Nothing ran" : "Empty"}</span>
                    )}
                  </td>
                  <td>
                    {(d.candidates ?? [])
                      .filter((c) => c.id !== d.puzzle_id)
                      .map((c) => (
                        <Link key={c.id} href={`/admin/puzzles/${c.id}`} style={{ marginRight: 8 }}>
                          #{c.id} <span className={`pill ${c.problems ? "bad" : c.status}`}>{c.problems ? `${c.problems} problems` : c.status}</span>
                        </Link>
                      ))}
                  </td>
                  <td>{d.puzzle_id && d.day >= today && <ActionButton run={unscheduleDayAction.bind(null, d.day)} label="Clear" confirm="Clear this date?" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="acard">
        <div className="actions">
          <h2 style={{ marginRight: "auto" }}>All puzzles</h2>
          {["", "draft", "approved", "published"].map((s) => (
            <Link key={s} className={`abtn small ${status === s || (!status && !s) ? "" : "quiet"}`} href={s ? `/admin/puzzles?status=${s}` : "/admin/puzzles"}>
              {s || "All"}
            </Link>
          ))}
          <form action={newBlankPuzzleAction}>
            <button className="abtn small">New blank puzzle</button>
          </form>
        </div>
        {shown.length === 0 ? (
          <p className="admin-notice">No puzzles here yet. Draft one with a model on the Create tab, or start a blank one.</p>
        ) : (
          <div className="table-wrap">
            <table className="atable">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Theme</th>
                  <th>Status</th>
                  <th>For date</th>
                  <th>Ran on</th>
                  <th>Rounds / words</th>
                  <th>Checks</th>
                  <th>Players</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/admin/puzzles/${p.id}`}>#{p.id}</Link>
                    </td>
                    <td>
                      <Link href={`/admin/puzzles/${p.id}`}>{p.theme || "Untitled"}</Link>
                    </td>
                    <td>
                      <span className={`pill ${p.status}`}>{p.status}</span>
                    </td>
                    <td>{p.target_date ? formatDay(p.target_date) : "—"}</td>
                    <td className="small">{(p.days ?? []).map((d) => formatDay(d)).join(", ") || "—"}</td>
                    <td>
                      {p.rounds} / {p.words}
                    </td>
                    <td>
                      {p.problems ? <span className="pill bad">{p.problems} problems</span> : <span className="pill published">passes</span>}
                      {p.warnings ? <span className="pill draft"> {p.warnings} warnings</span> : null}
                    </td>
                    <td>{p.plays}</td>
                    <td className="small muted">{p.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminFrame>
  );
}
