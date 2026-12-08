import AdminFrame from "@/components/admin/AdminFrame";
import { adminGate } from "@/lib/server/admin-gate";
import { playerList } from "@/lib/server/admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap admin", robots: { index: false, follow: false } };

export default async function PlayersPage() {
  const gate = await adminGate("/admin/players");
  if (gate) return gate;
  const rows = await playerList();
  return (
    <AdminFrame tab="players">
      <h1>Players</h1>
      <p className="admin-lead">Anonymous players, identified by a random id on their device, newest activity first.</p>
      {rows.length === 0 ? (
        <p className="admin-notice">No players yet. Anyone who finishes a game shows up here.</p>
      ) : (
        <section className="acard">
          <div className="table-wrap">
            <table className="atable">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>First seen</th>
                  <th>Last seen</th>
                  <th>Games</th>
                  <th>Ranked</th>
                  <th>Average</th>
                  <th>Best</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.name || <span className="muted">Player {r.id.slice(0, 4).toUpperCase()}</span>}
                    </td>
                    <td className="small">{new Date(r.first_seen).toLocaleString()}</td>
                    <td className="small">{new Date(r.last_seen).toLocaleString()}</td>
                    <td>{r.plays}</td>
                    <td>{r.ranked}</td>
                    <td>{r.avg ?? "—"}</td>
                    <td>{r.best ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AdminFrame>
  );
}
