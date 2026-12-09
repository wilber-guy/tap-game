"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newGame, quit, step, tap, tileOpacity, TICK_MS, type Game as EngineGame, type GameEvent } from "@/lib/game/engine";
import type { PuzzleContent } from "@/lib/game/types";
import type { GameplaySettings } from "@/lib/settings-defs";
import { getName, getPlayerId, loadPlayed, savePlayed, setName as storeName, type PlayedSummary } from "./storage";
import Leaderboard from "./Leaderboard";
import Countdown from "./Countdown";
import FitWord from "./FitWord";
import HowToPlay from "./HowToPlay";
import SiteHeader from "./SiteHeader";

const FINAL_PAUSE_MS = 1600;

interface Props {
  puzzleId: number;
  /** Puzzle number in the order puzzles first ran; null for an admin playtest of an unscheduled puzzle. */
  number: number | null;
  day: string;
  dayLabel: string;
  isToday: boolean;
  content: PuzzleContent;
  settings: GameplaySettings;
  admin: boolean;
}

interface Popup {
  id: number;
  slot: number;
  text: string;
  kind: "good" | "bad";
  born: number;
}

type Screen = "ready" | "playing" | "done";

export default function Game(props: Props) {
  const { content, settings } = props;
  const gameRef = useRef<EngineGame | null>(null);
  const [screen, setScreen] = useState<Screen>("ready");
  const [, setFrame] = useState(0);
  const [popups, setPopups] = useState<Popup[]>([]);
  // Result of the round that just ended, shown over the board until the next round starts.
  const [roundEnd, setRoundEnd] = useState<{ category: string; cleared: boolean; points: number } | null>(null);
  const [previous, setPrevious] = useState<PlayedSummary | null>(null);
  const [result, setResult] = useState<{ ranked: boolean; verified: boolean } | null>(null);
  const [quitArmed, setQuitArmed] = useState(false);
  const popupId = useRef(0);
  const finished = useRef(false);
  const [practice, setPractice] = useState(false);

  useEffect(() => {
    setPrevious(loadPlayed(props.puzzleId));
  }, [props.puzzleId]);

  const drain = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const evs: GameEvent[] = g.state.events.splice(0);
    if (!evs.length) return;
    const now = performance.now();
    const add: Popup[] = [];
    for (const e of evs) {
      if (e.kind === "correct" && e.slot !== undefined) add.push({ id: ++popupId.current, slot: e.slot, text: `+${e.points}`, kind: "good", born: now });
      if (e.kind === "wrong" && e.slot !== undefined) {
        add.push({ id: ++popupId.current, slot: e.slot, text: `${e.points}`, kind: "bad", born: now });
        navigator.vibrate?.(30);
      }
      if (e.kind === "round_end") {
        const rs = g.state.rounds[e.round!];
        setRoundEnd({ category: rs.category, cleared: rs.cleared, points: rs.points });
      }
      if (e.kind === "round_start") setRoundEnd(null);
    }
    if (add.length) setPopups((p) => [...p, ...add]);
  }, []);

  const finish = useCallback(async () => {
    const g = gameRef.current;
    if (!g || finished.current) return;
    finished.current = true;
    const st = g.state;
    const summary: PlayedSummary = {
      score: st.score,
      roundsPlayed: st.rounds.length,
      correct: st.correctTaps,
      wrong: st.wrongTaps,
      bestStreak: st.bestStreak,
      at: Date.now(),
    };
    if (!props.admin && !loadPlayed(props.puzzleId)) savePlayed(props.puzzleId, summary);
    setScreen("done");
    try {
      const res = await fetch("/api/play", {
        method: "POST",
        headers: { "content-type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          playerId: getPlayerId(),
          name: getName(),
          puzzleId: props.puzzleId,
          day: props.day,
          taps: st.taps,
          endTick: st.tick,
          endReason: st.endReason,
          score: st.score,
          rules: settings,
          playtest: props.admin,
        }),
      });
      if (res.ok) setResult(await res.json());
    } catch {
      /* a lost report never blocks the game */
    }
  }, [props.puzzleId, props.day, props.admin, settings]);

  const start = useCallback(() => {
    setPractice(props.admin || !!loadPlayed(props.puzzleId));
    finished.current = false;
    gameRef.current = newGame(content, settings);
    gameRef.current.state.events.length = 0;
    setPopups([]);
    setRoundEnd(null);
    setResult(null);
    setQuitArmed(false);
    setScreen("playing");
  }, [content, settings, props.puzzleId]);

  // Main loop: fixed ticks, paused while the page is hidden.
  useEffect(() => {
    if (screen !== "playing") return;
    let raf = 0;
    let endTimer = 0;
    let last = 0;
    let acc = 0;
    const loop = (now: number) => {
      const g = gameRef.current!;
      const dt = last ? Math.min(250, now - last) : 0;
      last = now;
      if (!document.hidden) {
        acc += dt;
        while (acc >= TICK_MS && g.state.phase !== "over") {
          step(g);
          acc -= TICK_MS;
        }
      }
      drain();
      setPopups((p) => (p.length && now - p[0].born > 900 ? p.filter((x) => now - x.born <= 900) : p));
      setFrame((f) => f + 1);
      if (g.state.phase === "over") {
        // Let the last round's result show before the end screen.
        if (g.state.endReason === "complete") endTimer = window.setTimeout(() => void finish(), FINAL_PAUSE_MS);
        else void finish();
      } else raf = requestAnimationFrame(loop);
    };
    const onVis = () => {
      last = 0;
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(endTimer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [screen, drain, finish]);

  const onTap = (i: number) => {
    const g = gameRef.current;
    if (!g) return;
    if (tap(g, i)) {
      drain();
      setFrame((f) => f + 1);
    }
  };

  const onQuit = () => {
    if (!quitArmed) {
      setQuitArmed(true);
      setTimeout(() => setQuitArmed(false), 2500);
      return;
    }
    const g = gameRef.current;
    if (g) {
      quit(g);
      void finish();
    }
  };

  if (screen === "ready") return <ReadyScreen {...props} previous={previous} onStart={start} />;

  const g = gameRef.current!;
  const st = g.state;
  if (screen === "done") {
    return <EndScreen {...props} game={g} result={result} firstPlay={!practice} onAgain={start} />;
  }

  const roundIdx = st.phase === "intermission" ? st.round + 1 : st.round;
  const round = content.rounds[Math.min(roundIdx, content.rounds.length - 1)];
  const durMs = (round.durationS || settings.round_duration_s) * 1000;
  const frac = st.phase === "round" ? Math.max(0, st.phaseLeftMs / durMs) : 1;
  const warn = st.phase === "round" && st.phaseLeftMs <= settings.timer_warning_s * 1000;

  return (
    <div className="play">
      <header className="play-top">
        <div className="hud">
          <span className="hud-score">{st.score}</span>
          <span className="hud-label">points</span>
        </div>
        <div className="hud hud-mid">
          <span className="hud-round">
            Round {Math.min(roundIdx + 1, content.rounds.length)} of {content.rounds.length}
          </span>
          {st.multiplier > 1 && <span className="hud-streak">x{st.multiplier.toFixed(1)}</span>}
        </div>
        <button className={`quit ${quitArmed ? "armed" : ""}`} onClick={onQuit}>
          {quitArmed ? "Tap to quit" : "Quit"}
        </button>
      </header>

      <div className={`category ${st.phase === "intermission" ? "next" : ""}`} key={roundIdx}>
        {round.category}
      </div>
      <div className="timer">
        <div className={`timer-fill ${warn ? "warn" : ""} ${warn && settings.timer_warning_pulse ? "pulse" : ""}`} style={{ transform: `scaleX(${frac})` }} />
      </div>

      <div className="board">
      <div className={`grid ${roundEnd ? "resting" : ""}`} style={{ gridTemplateColumns: `repeat(${content.cols}, minmax(0, 1fr))` }}>
        {st.slots.map((x, i) => {
          const w = x.wordId !== null ? g.byId.get(x.wordId) : null;
          const pop = popups.filter((p) => p.slot === i);
          return (
            <button
              key={i}
              className={`tile ${x.state}`}
              style={{ opacity: tileOpacity(g, x) }}
              onPointerDown={(e) => {
                e.preventDefault();
                onTap(i);
              }}
              disabled={x.state !== "live"}
              aria-label={w?.text ?? "empty"}
            >
              {w && <FitWord text={w.text} />}
              {pop.map((p) => (
                <span key={p.id} className={`popup ${p.kind}`}>
                  {p.text}
                </span>
              ))}
            </button>
          );
        })}
      </div>
      {roundEnd && (
        <div className="round-card" aria-live="polite">
          <div className={`round-result ${roundEnd.cleared ? "cleared" : ""}`}>
            {roundEnd.cleared ? `✓ ${roundEnd.category} cleared!` : `${roundEnd.category}: time's up`}
            {roundEnd.cleared && <span className="round-bonus">+{settings.round_clear_bonus} bonus</span>}
          </div>
          {st.phase === "intermission" && (
            <div className="round-next">
              <span>Next up</span>
              <strong>{round.category}</strong>
            </div>
          )}
        </div>
      )}
      </div>
      {props.admin && <p className="admin-note">Admin playtest: not ranked.</p>}
    </div>
  );
}

function ReadyScreen(props: Props & { previous: PlayedSummary | null; onStart: () => void }) {
  const [name, setNameState] = useState("");
  const [help, setHelp] = useState(false);
  useEffect(() => {
    setNameState(getName() ?? "");
    // Show how to play once, on a player's first visit.
    try {
      if (!localStorage.getItem("wordtap_seen_howto")) setHelp(true);
    } catch {}
  }, []);
  const closeHelp = useCallback(() => {
    setHelp(false);
    try {
      localStorage.setItem("wordtap_seen_howto", "1");
    } catch {}
  }, []);
  return (
    <>
    {!props.admin && <SiteHeader active={props.isToday ? "today" : "puzzles"} />}
    <div className="card-screen">
      <div className="card">
        <p className="eyebrow">{eyebrow(props)}</p>
        <h1 className="title">{props.isToday ? "Today's puzzle" : props.number ? `Puzzle ${props.number}` : "Puzzle"}</h1>
        <p className="lede">Tap the words that fit the category before time runs out.</p>
        {props.previous && (
          <p className="muted">
            You scored <strong>{props.previous.score}</strong> on this puzzle. Playing again is practice and won&apos;t be ranked.
          </p>
        )}
        <label className="field">
          <span>Name for the leaderboard (optional)</span>
          <input
            value={name}
            maxLength={24}
            placeholder="Anonymous"
            onChange={(e) => {
              setNameState(e.target.value);
              storeName(e.target.value);
            }}
          />
        </label>
        <button className="primary" onClick={props.onStart}>
          {props.previous ? "Play again" : "Start"}
        </button>
        <div className="ready-links">
          <button type="button" className="link-button" onClick={() => setHelp(true)}>
            How to play
          </button>
          {props.isToday ? (
            <a className="quiet-link" href="/puzzles">
              Play other puzzles
            </a>
          ) : (
            <a className="quiet-link" href="/">
              Today&apos;s puzzle
            </a>
          )}
        </div>
      </div>
      {props.previous && <Leaderboard puzzleId={props.puzzleId} />}
      {help && <HowToPlay settings={props.settings} rounds={props.content.rounds.length} onClose={closeHelp} />}
    </div>
    </>
  );
}

function EndScreen(props: Props & { game: EngineGame; result: { ranked: boolean; verified: boolean } | null; firstPlay: boolean; onAgain: () => void }) {
  const { game: g } = props;
  const st = g.state;
  const reason =
    st.endReason === "quit" ? "You left early." : st.endReason === "too_thin" ? "The board ran out of words." : "Puzzle complete!";
  return (
    <>
    {!props.admin && <SiteHeader active={props.isToday ? "today" : "puzzles"} />}
    <div className="card-screen">
      <div className="card">
        <p className="eyebrow">
          {reason} · {props.admin ? props.dayLabel : props.isToday ? "Today's puzzle" : props.number ? `Puzzle ${props.number}` : "Puzzle"}
        </p>
        <div className="slam">{st.score}</div>
        <p className="slam-label">points</p>
        <div className="stats">
          <Stat n={`${st.rounds.length}/${props.content.rounds.length}`} label="rounds" />
          <Stat n={st.correctTaps} label="correct" />
          <Stat n={st.wrongTaps} label="wrong" />
          <Stat n={st.bestStreak} label="best streak" />
        </div>
        {props.firstPlay ? (
          <p className="muted">Your first play of each puzzle counts for the leaderboard. Replays are practice.</p>
        ) : (
          <p className="muted">Practice round: your first score on this puzzle is the one ranked.</p>
        )}
        {props.isToday && (
          <p className="muted">
            Next puzzle in <Countdown />
          </p>
        )}
        <div className="row">
          <button className="primary" onClick={props.onAgain}>
            Play again
          </button>
          <a className="button-quiet" href="/puzzles">
            More puzzles
          </a>
        </div>
      </div>
      <Leaderboard puzzleId={props.puzzleId} refreshKey={props.result ? 1 : 0} />
      <div className="card">
        <h2>Round by round</h2>
        {st.rounds.map((r, i) => {
          const missed = r.seenMatches.filter((id) => !r.found.includes(id) && !st.retired[id]);
          return (
            <div className="round-row" key={i}>
              <div className="round-head">
                <strong>{r.category}</strong>
                <span className="muted">
                  {r.points >= 0 ? "+" : ""}
                  {r.points} {r.cleared ? "· cleared" : ""}
                </span>
              </div>
              <div className="chips">
                {r.found.map((id) => (
                  <span className="chip good" key={id}>
                    {g.byId.get(id)?.text}
                  </span>
                ))}
                {missed.map((id) => (
                  <span className="chip missed" key={id}>
                    {g.byId.get(id)?.text}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
        <p className="muted small">Green: found. Grey: matched the category but left untapped.</p>
      </div>
    </div>
    </>
  );
}

function eyebrow(props: Props): string {
  if (props.admin) return props.dayLabel;
  if (props.isToday) return props.number ? `#${props.number} · ${props.dayLabel}` : props.dayLabel;
  return "From the puzzle archive";
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <div className="stat">
      <span className="stat-n">{n}</span>
      <span className="stat-l">{label}</span>
    </div>
  );
}
