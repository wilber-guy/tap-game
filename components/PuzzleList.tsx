"use client";

import { useEffect, useState } from "react";
import { loadAllPlayed, type PlayedSummary } from "./storage";

export interface PuzzleListItem {
  puzzleId: number;
  number: number;
  href: string;
  tag: "today" | "coming" | null;
}

/** The puzzle list, with this device's played puzzles and scores from local storage. */
export default function PuzzleList({ puzzles }: { puzzles: PuzzleListItem[] }) {
  const [played, setPlayed] = useState<Record<string, PlayedSummary> | null>(null);
  const [unplayedOnly, setUnplayedOnly] = useState(false);
  useEffect(() => setPlayed(loadAllPlayed()), []);

  if (!puzzles.length) return <p>No puzzles yet. Check back tomorrow.</p>;
  const out = puzzles.filter((p) => p.tag !== "coming");
  const done = played ? out.filter((p) => played[p.puzzleId]).length : 0;
  const shown = unplayedOnly && played ? puzzles.filter((p) => !played[p.puzzleId]) : puzzles;

  return (
    <>
      {played && (
        <div className="pl-summary">
          <span>
            You&apos;ve played <strong>{done}</strong> of {out.length}
          </span>
          {done > 0 && (
            <label className="pl-toggle">
              <input type="checkbox" checked={unplayedOnly} onChange={(e) => setUnplayedOnly(e.target.checked)} />
              Unplayed only
            </label>
          )}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="muted">You&apos;ve played every puzzle so far. A new one comes out each day.</p>
      ) : (
        <ul className="puzzle-list">
          {shown.map((p) => {
            const mine = played?.[p.puzzleId];
            return (
              <li key={p.puzzleId}>
                <a href={p.href} className={mine ? "played" : ""}>
                  <span className="pl-num" aria-hidden="true">{mine ? "✓" : `#${p.number}`}</span>
                  <span className="pl-main">
                    <strong>Puzzle {p.number}</strong>
                    {p.tag === "today" && <span className="pl-tag today">Today</span>}
                    {p.tag === "coming" && <span className="pl-tag">Coming</span>}
                  </span>
                  <span className="pl-status">{mine ? <>{mine.score} pts</> : played ? <span className="pl-play">Play</span> : null}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
