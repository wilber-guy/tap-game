import PasswordCard from "@/components/PasswordCard";
import PuzzleList from "@/components/PuzzleList";
import SiteHeader from "@/components/SiteHeader";
import { isAdmin, playStatus } from "@/lib/server/gate";
import { availablePuzzles } from "@/lib/server/puzzles";
import { getSettings } from "@/lib/server/settings";
import { todayET } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AllPuzzles() {
  const status = await playStatus();
  if (status !== "allowed") return <PasswordCard scope="beta" next="/puzzles" status={status} />;
  const { site } = await getSettings();
  const today = todayET();
  const puzzles = await availablePuzzles(site.open_puzzles || (await isAdmin()));
  return (
    <>
      <SiteHeader active="puzzles" />
      <div className="card-screen">
        <div className="card">
          <h1 className="title">All puzzles</h1>
          <p className="muted">Play any puzzle that has come out. Your first play of each one counts for its leaderboard, even when you play it late.</p>
          <PuzzleList
            puzzles={puzzles.map((p) => ({
              puzzleId: p.puzzleId,
              number: p.number,
              href: p.today ? "/" : `/day/${p.firstDay}`,
              tag: p.today ? "today" : p.firstDay > today ? "coming" : null,
            }))}
          />
        </div>
      </div>
    </>
  );
}
