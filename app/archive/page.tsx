import PasswordCard from "@/components/PasswordCard";
import { isAdmin, playStatus } from "@/lib/server/gate";
import { playableDays } from "@/lib/server/puzzles";
import { getSettings } from "@/lib/server/settings";
import { formatDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function Archive() {
  const status = await playStatus();
  if (status !== "allowed") return <PasswordCard scope="beta" next="/archive" status={status} />;
  const { site } = await getSettings();
  const days = await playableDays(site.open_puzzles || (await isAdmin()));
  const today = todayET();
  return (
    <div className="card-screen">
      <div className="card">
        <h1 className="title">Past puzzles</h1>
        <p className="muted">Your first play of each puzzle counts for its leaderboard, even when you play it late.</p>
        <ul className="archive">
          <li>
            <a href="/">
              <strong>Today</strong> <span className="muted">{formatDay(today)}</span>
            </a>
          </li>
          {days
            .filter((d) => d.day !== today)
            .map((d) => (
              <li key={d.day}>
                <a href={`/day/${d.day}`}>
                  <strong>{formatDay(d.day)}</strong>
                  {d.day > today && <span className="muted"> · coming</span>}
                </a>
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}
