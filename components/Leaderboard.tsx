"use client";

import { useEffect, useState } from "react";
import { getPlayerId } from "./storage";

interface Row {
  rank: number;
  name: string;
  score: number;
  you: boolean;
}
interface Data {
  top: Row[];
  you: Row | null;
  total: number;
}

export default function Leaderboard({ puzzleId, refreshKey = 0 }: { puzzleId: number; refreshKey?: number }) {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/leaderboard?puzzleId=${puzzleId}&playerId=${encodeURIComponent(getPlayerId())}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setData(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [puzzleId, refreshKey]);
  if (!data) return <div className="card leaderboard"><h2>Leaderboard</h2><p className="muted">Loading…</p></div>;
  return (
    <div className="card leaderboard">
      <h2>Leaderboard</h2>
      {data.total === 0 ? (
        <p className="muted">No ranked scores yet.</p>
      ) : (
        <>
          <ol>
            {data.top.map((r) => (
              <li key={r.rank} className={r.you ? "you" : ""}>
                <span className="lb-rank">{r.rank}</span>
                <span className="lb-name">{r.name}{r.you ? " (you)" : ""}</span>
                <span className="lb-score">{r.score}</span>
              </li>
            ))}
          </ol>
          {data.you && !data.top.some((r) => r.you) && (
            <p className="muted">
              You are {data.you.rank} of {data.total} with {data.you.score}.
            </p>
          )}
          <p className="muted small">{data.total} ranked {data.total === 1 ? "player" : "players"}. First plays only.</p>
        </>
      )}
    </div>
  );
}
