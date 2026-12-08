import "server-only";
import Game from "@/components/Game";
import PasswordCard from "@/components/PasswordCard";
import { isAdmin, playStatus } from "./gate";
import { puzzleForDay } from "./puzzles";
import { getSettings } from "./settings";
import { formatDay, todayET } from "../time";

/** Shared body of "/" and "/day/<date>". */
export async function PlayPage({ day, path }: { day: string; path: string }) {
  const status = await playStatus();
  if (status !== "allowed") return <PasswordCard scope="beta" next={path} status={status} />;
  const today = todayET();
  const admin = await isAdmin();
  const { gameplay, site } = await getSettings();
  if (day > today && !site.open_puzzles && !admin) return <Message title="Not yet" body="That puzzle isn't out yet. Come back on its day." />;
  const p = await puzzleForDay(day);
  if (!p) return <Message title="No puzzle" body={`There is no puzzle for ${formatDay(day)}.`} />;
  return (
    <Game
      puzzleId={p.id}
      day={day}
      dayLabel={formatDay(day, { weekday: "long", month: "long", day: "numeric" })}
      isToday={day === today}
      content={p.content}
      settings={gameplay}
      admin={false}
    />
  );
}

export function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="card-screen">
      <div className="card">
        <h1 className="title">{title}</h1>
        <p>{body}</p>
        <a className="quiet-link" href="/">Today&apos;s puzzle</a>
        <a className="quiet-link" href="/archive">Past puzzles</a>
      </div>
    </div>
  );
}
