import AdminFrame from "@/components/admin/AdminFrame";
import { adminGate } from "@/lib/server/admin-gate";
import { costSummary } from "@/lib/server/admin";
import { formatDay } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

const usd = (s: string | number) => `$${Number(s).toFixed(2)}`;

export default async function CostsPage() {
  const gate = await adminGate("/admin/costs");
  if (gate) return gate;
  const c = await costSummary();
  const max = Math.max(0.0001, ...c.perDay.map((d) => Number(d.usd)));
  return (
    <AdminFrame tab="costs">
      <h1>Costs</h1>
      <p className="admin-lead">Every paid model call, with its cost. Days start at midnight US Eastern.</p>
      <div className="kpis">
        <div className="kpi">
          Today<strong>{usd(c.tiles.today)}</strong>
          <span className="muted small">{c.tiles.today_n} calls</span>
        </div>
        <div className="kpi">
          Last 7 days<strong>{usd(c.tiles.week)}</strong>
          <span className="muted small">{c.tiles.week_n} calls</span>
        </div>
        <div className="kpi">
          All time<strong>{usd(c.tiles.all)}</strong>
          <span className="muted small">{c.tiles.all_n} calls</span>
        </div>
      </div>
      <section className="acard">
        <h2>Spend per day, last 14 days</h2>
        <div className="bars">
          {c.perDay.map((d) => (
            <div key={d.day} style={{ height: `${(Number(d.usd) / max) * 100}%` }} title={`${formatDay(d.day)}: ${usd(d.usd)}`} />
          ))}
        </div>
        <div className="actions muted small" style={{ justifyContent: "space-between" }}>
          <span>{formatDay(c.perDay[0].day)}</span>
          <span>{formatDay(c.perDay[c.perDay.length - 1].day)}</span>
        </div>
      </section>
      {c.tiles.all_n === 0 ? (
        <p className="admin-notice">No model calls yet. Every paid call is counted here with its cost as soon as it happens.</p>
      ) : (
        <div className="settings-grid">
          <section className="acard">
            <h2>By purpose</h2>
            <table className="atable">
              <tbody>
                {c.byPurpose.map((r) => (
                  <tr key={r.purpose}>
                    <td>{r.purpose === "draft" ? "Puzzle drafts" : r.purpose}</td>
                    <td>{r.n} calls</td>
                    <td className="tabular">{usd(r.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="acard">
            <h2>By model</h2>
            <table className="atable">
              <tbody>
                {c.byModel.map((r) => (
                  <tr key={r.model}>
                    <td>{r.model}</td>
                    <td className="small">
                      {r.n} calls · {r.input.toLocaleString()} in / {r.output.toLocaleString()} out
                    </td>
                    <td className="tabular">{usd(r.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </AdminFrame>
  );
}
