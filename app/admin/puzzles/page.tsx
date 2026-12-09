import Link from "next/link";
import AdminFrame from "@/components/admin/AdminFrame";
import { adminGate } from "@/lib/server/admin-gate";
import { puzzleList, puzzleSources, statusCounts, type PuzzleFilters } from "@/lib/server/admin";
import { syncStatuses } from "@/lib/server/puzzles";
import { PUZZLE_STATUSES } from "@/lib/db/schema";
import { formatDay, isDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

type Search = Record<string, string | undefined>;

const SORTS = { newest: "Newest first", oldest: "Oldest first", date: "Latest run or date", plays: "Most played" } as const;

function filtersFrom(sp: Search): PuzzleFilters {
  const pick = <T extends string>(v: string | undefined, ok: readonly T[]) => (ok as readonly string[]).includes(v ?? "") ? (v as T) : undefined;
  return {
    status: pick(sp.status, PUZZLE_STATUSES),
    q: sp.q?.slice(0, 100) || undefined,
    from: isDay(sp.from) ? sp.from : undefined,
    to: isDay(sp.to) ? sp.to : undefined,
    checks: pick(sp.checks, ["passes", "problems"] as const),
    source: sp.source || undefined,
    ran: pick(sp.ran, ["yes", "no"] as const),
    sort: pick(sp.sort, Object.keys(SORTS) as (keyof typeof SORTS)[]),
  };
}

/** Link to this page with one filter changed, keeping the others. */
function withFilter(f: PuzzleFilters, key: keyof PuzzleFilters, value: string | undefined) {
  const params = new URLSearchParams();
  const next = { ...f, [key]: value };
  for (const [k, v] of Object.entries(next)) if (v) params.set(k, String(v));
  const s = params.toString();
  return s ? `/admin/puzzles?${s}` : "/admin/puzzles";
}

export default async function PuzzlesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const gate = await adminGate("/admin/puzzles");
  if (gate) return gate;
  const f = filtersFrom(await searchParams);
  await syncStatuses();
  const [list, counts, sources] = await Promise.all([puzzleList(f), statusCounts(), puzzleSources()]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const today = todayET();
  const filtered = Boolean(f.q || f.from || f.to || f.checks || f.source || f.ran);
  return (
    <AdminFrame tab="puzzles">
      <div className="actions">
        <h1 style={{ marginRight: "auto" }}>Puzzles</h1>
        <Link className="abtn small" href="/admin/create">
          Create a puzzle
        </Link>
      </div>
      <p className="admin-lead">Every puzzle. Drafts need review; accepted puzzles are ready to schedule; scheduled ones are on a date from today on.</p>

      <nav className="status-tabs">
        <Link className={!f.status ? "on" : ""} href={withFilter(f, "status", undefined)}>
          All <span>{total}</span>
        </Link>
        {PUZZLE_STATUSES.map((s) => (
          <Link key={s} className={f.status === s ? "on" : ""} href={withFilter(f, "status", s)}>
            {s[0].toUpperCase() + s.slice(1)} <span>{counts[s] ?? 0}</span>
          </Link>
        ))}
      </nav>

      <form className="acard filter-bar" action="/admin/puzzles">
        {f.status && <input type="hidden" name="status" value={f.status} />}
        <label className="field grow">
          <span>Search</span>
          <input type="search" name="q" defaultValue={f.q} placeholder="Theme, category, word or #id" />
        </label>
        <label className="field">
          <span>From</span>
          <input type="date" name="from" defaultValue={f.from} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" name="to" defaultValue={f.to} />
        </label>
        <label className="field">
          <span>Checks</span>
          <select name="checks" defaultValue={f.checks ?? ""}>
            <option value="">Any</option>
            <option value="passes">Passes</option>
            <option value="problems">Has problems</option>
          </select>
        </label>
        <label className="field">
          <span>Has run</span>
          <select name="ran" defaultValue={f.ran ?? ""}>
            <option value="">Any</option>
            <option value="yes">Has run</option>
            <option value="no">Never run</option>
          </select>
        </label>
        <label className="field">
          <span>Source</span>
          <select name="source" defaultValue={f.source ?? ""}>
            <option value="">Any</option>
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Sort</span>
          <select name="sort" defaultValue={f.sort ?? "newest"}>
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="actions filter-buttons">
          <button className="abtn small">Apply</button>
          {(filtered || f.sort) && (
            <Link className="abtn quiet small" href={f.status ? `/admin/puzzles?status=${f.status}` : "/admin/puzzles"}>
              Clear
            </Link>
          )}
        </div>
        <p className="muted small" style={{ margin: 0, gridColumn: "1 / -1" }}>
          Dates match a puzzle's made-for date or any day it ran or is scheduled.
        </p>
      </form>

      <section className="acard">
        <p className="muted small" style={{ margin: 0 }}>
          {list.length === 500 ? "Showing the first 500 matches." : `${list.length} puzzle${list.length === 1 ? "" : "s"}.`}
        </p>
        {list.length === 0 ? (
          <p className="admin-notice">
            {filtered || f.status ? "Nothing matches these filters." : "No puzzles yet."} <Link href="/admin/create">Create one</Link>.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="atable">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Theme and categories</th>
                  <th>Status</th>
                  <th>Made for</th>
                  <th>Runs</th>
                  <th>Words</th>
                  <th>Checks</th>
                  <th>Players</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const days = p.days ?? [];
                  const next = days.find((d) => d >= today);
                  const past = days.filter((d) => d < today);
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/admin/puzzles/${p.id}`}>#{p.id}</Link>
                      </td>
                      <td>
                        <Link href={`/admin/puzzles/${p.id}`}>{p.theme || "Untitled"}</Link>
                        <div className="muted small">{(p.categories ?? []).join(" · ")}</div>
                      </td>
                      <td>
                        <span className={`pill ${p.status}`}>{p.status}</span>
                      </td>
                      <td className="small">{p.target_date ? formatDay(p.target_date) : "—"}</td>
                      <td className="small">
                        {next && <div>Next: {next === today ? "today" : formatDay(next)}</div>}
                        {past.length > 0 && (
                          <div className="muted">
                            Ran {past.length}×, last {formatDay(past[past.length - 1])}
                          </div>
                        )}
                        {!next && !past.length && <span className="muted">Never</span>}
                      </td>
                      <td>
                        {p.rounds} / {p.words}
                      </td>
                      <td>
                        {p.problems ? <span className="pill bad">{p.problems} problems</span> : <span className="pill good">passes</span>}
                        {p.warnings ? <span className="pill draft"> {p.warnings} warnings</span> : null}
                      </td>
                      <td>{p.plays}</td>
                      <td className="small muted">{p.source}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminFrame>
  );
}
