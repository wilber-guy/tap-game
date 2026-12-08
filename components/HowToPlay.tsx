"use client";

import { useEffect, useState } from "react";
import type { GameplaySettings } from "@/lib/settings-defs";

type Demo = { word: string; mark?: "good" | "bad" | "fade"; pop?: string };

interface Slide {
  title: string;
  text: string;
  category: string;
  timer: "full" | "running" | "low";
  tiles: Demo[];
}

function slides(s: GameplaySettings, rounds: number): Slide[] {
  const bonus = s.points_correct + Math.round(s.speed_bonus_max * 0.8);
  return [
    {
      title: "Tap what fits",
      text: "Tap every word that fits the category.",
      category: "Fruit",
      timer: "full",
      tiles: [{ word: "apple", mark: "good", pop: `+${s.points_correct}` }, { word: "rock" }, { word: "pear" }, { word: "drum" }, { word: "kiwi" }, { word: "sock" }],
    },
    {
      title: "Skip the rest",
      text: `A wrong tap costs ${Math.abs(s.points_incorrect)} points. Words you skip cost nothing.`,
      category: "Fruit",
      timer: "running",
      tiles: [{ word: "apple", mark: "fade" }, { word: "rock", mark: "bad", pop: `${s.points_incorrect}` }, { word: "pear" }, { word: "drum" }, { word: "kiwi" }, { word: "sock" }],
    },
    {
      title: "Beat the bar",
      text: `${rounds} rounds, ${s.round_duration_s} seconds each. Find every match to finish a round early for a bonus.`,
      category: "Animal",
      timer: "low",
      tiles: [{ word: "tiger", mark: "good" }, { word: "owl", mark: "good", pop: `+${s.round_clear_bonus} bonus` }, { word: "lamp" }, { word: "coin" }, { word: "frog", mark: "good" }, { word: "map" }],
    },
    {
      title: "Be quick",
      text: "Early taps and streaks of correct taps score more.",
      category: "Color",
      timer: "running",
      tiles: [{ word: "teal", mark: "good" }, { word: "navy", mark: "good" }, { word: "gold", mark: "good", pop: `+${Math.round(bonus * 1.2)}` }, { word: "kite" }, { word: "beige" }, { word: "cup" }],
    },
  ];
}

export default function HowToPlay({ settings, rounds, onClose }: { settings: GameplaySettings; rounds: number; onClose: () => void }) {
  const list = slides(settings, rounds);
  const [i, setI] = useState(0);
  const s = list[i];
  const last = i === list.length - 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => Math.min(list.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list.length, onClose]);
  return (
    <div className="htp-backdrop" role="dialog" aria-modal="true" aria-label="How to play" onClick={onClose}>
      <div className="htp" onClick={(e) => e.stopPropagation()}>
        <button className="htp-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <div className="htp-demo" key={i} aria-hidden="true">
          <div className="htp-cat">{s.category}</div>
          <div className="htp-timer">
            <div className={`htp-fill ${s.timer}`} />
          </div>
          <div className="htp-grid">
            {s.tiles.map((t) => (
              <div key={t.word} className={`htp-tile ${t.mark ?? ""}`}>
                {t.word}
                {t.pop && <span className={`htp-pop ${t.mark === "bad" ? "bad" : "good"}`}>{t.pop}</span>}
              </div>
            ))}
          </div>
        </div>
        <h2 className="htp-title">{s.title}</h2>
        <p className="htp-text">{s.text}</p>
        <div className="htp-dots">
          {list.map((_, j) => (
            <button key={j} className={j === i ? "on" : ""} aria-label={`Slide ${j + 1}`} onClick={() => setI(j)} />
          ))}
        </div>
        <div className="htp-nav">
          <button className="button-quiet" onClick={() => (i === 0 ? onClose() : setI(i - 1))}>
            {i === 0 ? "Skip" : "Back"}
          </button>
          <button className="primary" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
