import Link from "next/link";
import AdminFrame from "@/components/admin/AdminFrame";
import ActionButton from "@/components/admin/ActionButton";
import AssignDay from "@/components/admin/AssignDay";
import { unscheduleDayAction } from "@/app/admin/actions";
import { adminGate } from "@/lib/server/admin-gate";
import { scheduleDays, schedulePool } from "@/lib/server/admin";
import { getPuzzle, previewFallback, syncStatuses } from "@/lib/server/puzzles";
import { getSettings } from "@/lib/server/settings";
import { addDays, formatDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

const FILLED_BY: Record<string, string> = { fallback: "fallback", rerun: "fallback rerun", "auto-draft": "unreviewed draft" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ ahead?: string }> }) {
  const gate = await adminGate("/admin/schedule");
  if (gate) return gate;
  const { ahead: rawAhead } = await searchParams;
  const ahead = [14, 30, 60, 90].includes(Number(rawAhead)) ? Number(rawAhead) : 30;
  await syncStatuses();
  const today = todayET();
  const [days, pool, { creation }] = await Promise.all([scheduleDays(addDays(today, -7), addDays(today, ahead)), schedulePool(), getSettings()]);
  const nextEmpty = days.find((d) => d.day >= today && !d.puzzle_id)?.day;
  const pick = nextEmpty ? await previewFallback(nextEmpty) : null;
  const picked = pick ? await getPuzzle(pick.id) : null;
  const options = pool.filter((p) => !p.problems).map((p) => ({ id: p.id, label: `#${p.id} ${p.theme || "Untitled"}${p.runs ? ` (ran ${p.runs}×)` : ""}` }));
  const accepted = pool.filter((p) => p.status === "accepted");
  const scheduled = pool.filter((p) => p.status === "scheduled");
  return (
    <AdminFrame tab="schedule">
      <h1>Schedule</h1>
      <p className="admin-lead">What runs each day. Only accepted puzzles can go on the schedule.</p>

      <p className="fallback-note small">
        <strong>Empty days.</strong> When a day starts with nothing scheduled, it gets{" "}
        {creation.fallback_order === "rerun_first"
          ? "the accepted puzzle that ran longest ago, or else an accepted puzzle that has never run"
          : "an accepted puzzle that has never run, or else the accepted puzzle that ran longest ago"}
        . Drafts never run on their own. You can switch this order in <Link href="/admin/settings">Settings</Link> (fallback_order).{" "}
        {nextEmpty &&
          (picked ? (
            <>
              Right now, {formatDay(nextEmpty)} would get{" "}
              <Link href={`/admin/puzzles/${picked.id}`}>
                #{picked.id} {picked.theme}
              </Link>
              {pick?.filledBy === "rerun" ? " (a rerun)" : ""}.
            </>
          ) : (
            <strong className="bad">Right now there is no accepted puzzle to fall back on, so {formatDay(nextEmpty)} would have no puzzle.</strong>
          ))}
      </p>

      <section className="acard">
        <div className="actions">
          <h2 style={{ marginRight: "auto" }}>Calendar</h2>
          {[14, 30, 60, 90].map((n) => (
            <Link key={n} className={`abtn small ${ahead === n ? "" : "quiet"}`} href={`/admin/schedule?ahead=${n}`}>
              {n} days
            </Link>
          ))}
        </div>
        <div className="table-wrap">
          <table className="atable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Puzzle</th>
                <th>Players</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const past = d.day < today;
                return (
                  <tr key={d.day} className={`day-row ${d.day === today ? "today" : past ? "past" : ""}`}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {d.day === today ? <strong>Today</strong> : formatDay(d.day)} <span className="muted small">{d.day}</span>
                    </td>
                    <td>
                      {d.puzzle_id ? (
                        <>
                          <Link href={`/admin/puzzles/${d.puzzle_id}`}>
                            #{d.puzzle_id} {d.theme}
                          </Link>
                          {d.filled_by && d.filled_by !== "admin" && <span className="pill draft"> {FILLED_BY[d.filled_by] ?? d.filled_by}</span>}
                          {d.status === "draft" && <span className="pill bad"> now a draft</span>}
                        </>
                      ) : (
                        <span className="muted">{past ? "Nothing ran" : "Empty, the fallback fills it"}</span>
                      )}
                    </td>
                    <td>{d.puzzle_id && d.day <= today ? d.plays : ""}</td>
                    <td>
                      {!past && (
                        <span className="actions">
                          <AssignDay day={d.day} options={options} current={d.puzzle_id} />
                          {d.puzzle_id && <ActionButton run={unscheduleDayAction.bind(null, d.day)} label="Clear" confirm="Clear this date?" />}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="settings-grid">
        <section className="acard">
          <h2>Scheduled ({scheduled.length})</h2>
          {scheduled.length === 0 ? (
            <p className="admin-notice">Nothing is scheduled from today on.</p>
          ) : (
            <PoolTable rows={scheduled} today={today} />
          )}
        </section>
        <section className="acard">
          <h2>Accepted, not scheduled ({accepted.length})</h2>
          {accepted.length === 0 ? (
            <p className="admin-notice">
              No accepted puzzles are waiting. Accept drafts on the <Link href="/admin/puzzles?status=draft">Puzzles</Link> tab so empty days have something to fall back on.
            </p>
          ) : (
            <PoolTable rows={accepted} today={today} />
          )}
        </section>
      </div>
    </AdminFrame>
  );
}

function PoolTable({ rows, today }: { rows: Awaited<ReturnType<typeof schedulePool>>; today: string }) {
  return (
    <div className="table-wrap">
      <table className="atable">
        <thead>
          <tr>
            <th>Puzzle</th>
            <th>Next run</th>
            <th>Has run</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={`/admin/puzzles/${p.id}`}>
                  #{p.id} {p.theme || "Untitled"}
                </Link>
                {p.problems > 0 && <span className="pill bad"> {p.problems} problems</span>}
              </td>
              <td className="small">{p.next_run ? (p.next_run === today ? "Today" : formatDay(p.next_run)) : "—"}</td>
              <td className="small">{p.runs ? `${p.runs}×, last ${formatDay(p.last_run!)}` : <span className="muted">Never</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
