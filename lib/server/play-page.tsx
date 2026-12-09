import "server-only";
import Game from "@/components/Game";
import PasswordCard from "@/components/PasswordCard";
import SiteHeader from "@/components/SiteHeader";
import { isAdmin, playStatus } from "./gate";
import { availablePuzzles, puzzleForDay } from "./puzzles";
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
  // Number by first run, counting future dates too so a beta tester's early look gets the same number.
  const number = (await availablePuzzles(true)).find((x) => x.puzzleId === p.id)?.number ?? null;
  return (
    <Game
      number={number}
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
    <>
      <SiteHeader />
      <div className="card-screen">
        <div className="card">
          <h1 className="title">{title}</h1>
          <p>{body}</p>
          <a className="primary as-button" href="/">Today&apos;s puzzle</a>
          <a className="quiet-link" href="/puzzles">All puzzles</a>
        </div>
      </div>
    </>
  );
}
