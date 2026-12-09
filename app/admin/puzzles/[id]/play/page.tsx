import { notFound } from "next/navigation";
import Game from "@/components/Game";
import { adminGate } from "@/lib/server/admin-gate";
import { getPuzzle } from "@/lib/server/puzzles";
import { getSettings } from "@/lib/server/settings";
import { formatDay, todayET } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Word Tap playtest", robots: { index: false, follow: false } };

export default async function Playtest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gate = await adminGate(`/admin/puzzles/${id}/play`);
  if (gate) return gate;
  const p = await getPuzzle(Number(id));
  if (!p) notFound();
  const { gameplay } = await getSettings();
  const day = p.targetDate ?? todayET();
  return (
    <>
      <a href={`/admin/puzzles/${p.id}`} style={{ position: "fixed", top: 8, left: 8, zIndex: 10, background: "#1d1a2e", color: "#fff", padding: "4px 10px", borderRadius: 999, fontSize: 13, textDecoration: "none" }}>
        ← Exit playtest
      </a>
      <div style={{ position: "fixed", top: 8, right: 8, zIndex: 10, background: "rgba(29,26,46,0.85)", color: "#fff", padding: "4px 10px", borderRadius: 999, fontSize: 12, maxWidth: "60vw", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {p.content.rounds.map((r, i) => `${i + 1}. ${r.category}`).join("  ·  ")}
      </div>
      <Game puzzleId={p.id} number={null} day={day} dayLabel={`Playtest #${p.id} · ${formatDay(day)}`} isToday={false} content={p.content} settings={gameplay} admin />
    </>
  );
}
