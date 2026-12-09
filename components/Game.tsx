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
import SoundToggle from "./SoundToggle";
import { playBreak, playChime, playMilestone, playPop, playThud, playTick, setVolume, unlock } from "./sound";

const FINAL_PAUSE_MS = 1600;
const FLY_MS = 520;
const CONFETTI_COLORS = ["#ffc53d", "#23803d", "#2f7f8f", "#c9304f", "#7b5cd6", "#ff8a3d"];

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

/** Points flying from a tapped tile into the score. Coordinates are viewport pixels. */
interface Fly {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  text: string;
  born: number;
}

interface Callout {
  id: number;
  text: string;
  sub: string;
}

interface Confetti {
  id: number;
  pieces: { x: number; y: number; r: number; c: string; d: number; w: number }[];
}

type Screen = "ready" | "playing" | "done";

function easeOut(t: number) {
  return 1 - (1 - t) ** 3;
}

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
  const [flies, setFlies] = useState<Fly[]>([]);
  const [callout, setCallout] = useState<Callout | null>(null);
  const [broken, setBroken] = useState<{ id: number; text: string } | null>(null);
  const [confetti, setConfetti] = useState<Confetti | null>(null);
  const tileEls = useRef<(HTMLButtonElement | null)[]>([]);
  const scoreEl = useRef<HTMLSpanElement | null>(null);
  // Streak and multiplier as of the last drain, to spot milestones and breaks.
  const lastStreak = useRef({ streak: 0, multiplier: 1 });
  // Score count-up: animates the shown score from `from` to `to`.
  const scoreAnim = useRef({ from: 0, to: 0, start: 0, shown: 0 });
  // Next warning tick, as ms left in the round.
  const tickNext = useRef({ round: -1, at: 0 });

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
    const fly: Fly[] = [];
    const st = g.state;
    const prev = lastStreak.current;
    for (const e of evs) {
      if (e.kind === "correct" && e.slot !== undefined) {
        playPop(st.streak);
        const from = tileEls.current[e.slot]?.getBoundingClientRect();
        const to = scoreEl.current?.getBoundingClientRect();
        if (from && to) {
          const x = from.left + from.width / 2;
          const y = from.top + from.height / 2;
          fly.push({ id: ++popupId.current, x, y, dx: to.left + to.width / 2 - x, dy: to.top + to.height / 2 - y, text: `+${e.points}`, born: now });
        } else add.push({ id: ++popupId.current, slot: e.slot, text: `+${e.points}`, kind: "good", born: now });
      }
      if (e.kind === "wrong" && e.slot !== undefined) {
        add.push({ id: ++popupId.current, slot: e.slot, text: `${e.points}`, kind: "bad", born: now });
        navigator.vibrate?.(30);
        playThud();
        if (prev.streak >= settings.streak_break_min) {
          playBreak();
          setBroken({ id: ++popupId.current, text: `x${prev.multiplier.toFixed(1)}` });
        }
      }
      if (e.kind === "round_clear") {
        playChime();
        if (settings.confetti_pieces > 0) setConfetti({ id: ++popupId.current, pieces: makeConfetti(settings.confetti_pieces) });
      }
      if (e.kind === "round_end") {
        const rs = g.state.rounds[e.round!];
        setRoundEnd({ category: rs.category, cleared: rs.cleared, points: rs.points });
      }
      if (e.kind === "round_start") setRoundEnd(null);
    }
    if (add.length) setPopups((p) => [...p, ...add]);
    if (fly.length) setFlies((f) => [...f, ...fly]);
    // Streak call-out: every N in a row, and when the multiplier reaches its cap.
    const every = settings.streak_callout_every;
    if (every > 0 && st.streak > prev.streak) {
      const hitCap = st.multiplier >= settings.streak_max && prev.multiplier < settings.streak_max && settings.streak_max > 1;
      const hitMilestone = Math.floor(st.streak / every) > Math.floor(prev.streak / every);
      if (hitCap || hitMilestone) {
        playMilestone();
        setCallout({
          id: ++popupId.current,
          text: hitCap ? "Max streak!" : `${Math.floor(st.streak / every) * every} in a row!`,
          sub: `x${st.multiplier.toFixed(1)}`,
        });
      }
    }
    lastStreak.current = { streak: st.streak, multiplier: st.multiplier };
  }, [settings]);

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
    unlock();
    setVolume(settings.sound_volume);
    lastStreak.current = { streak: 0, multiplier: 1 };
    scoreAnim.current = { from: 0, to: 0, start: 0, shown: 0 };
    tickNext.current = { round: -1, at: 0 };
    setPopups([]);
    setFlies([]);
    setCallout(null);
    setBroken(null);
    setConfetti(null);
    setRoundEnd(null);
    setResult(null);
    setQuitArmed(false);
    setScreen("playing");
  }, [content, settings, props.puzzleId]);

  // Clock ticks while the timer bar is red, closer together as time runs out.
  const warningTick = useCallback(
    (g: EngineGame) => {
      const st = g.state;
      const warnMs = settings.timer_warning_s * 1000;
      if (!settings.warning_ticks || warnMs <= 0 || st.phase !== "round") return;
      const left = st.phaseLeftMs;
      if (left > warnMs || left <= 0) return;
      const t = tickNext.current;
      if (t.round !== st.round) {
        t.round = st.round;
        t.at = warnMs;
      }
      if (left <= t.at) {
        const frac = left / warnMs;
        playTick(1 - frac);
        t.at = left - (220 + 780 * frac);
      }
    },
    [settings],
  );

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
      warningTick(g);
      setPopups((p) => (p.length && now - p[0].born > 900 ? p.filter((x) => now - x.born <= 900) : p));
      setFlies((f) => (f.length && now - f[0].born > FLY_MS ? f.filter((x) => now - x.born <= FLY_MS) : f));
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
  }, [screen, drain, finish, warningTick]);

  // Clear one-shot effects once their animation has played.
  useEffect(() => {
    if (!callout) return;
    const t = window.setTimeout(() => setCallout(null), 1100);
    return () => clearTimeout(t);
  }, [callout]);
  useEffect(() => {
    if (!broken) return;
    const t = window.setTimeout(() => setBroken(null), 800);
    return () => clearTimeout(t);
  }, [broken]);
  useEffect(() => {
    if (!confetti) return;
    const t = window.setTimeout(() => setConfetti(null), 1800);
    return () => clearTimeout(t);
  }, [confetti]);

  const onTap = (i: number) => {
    const g = gameRef.current;
    if (!g) return;
    unlock();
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

  const now = performance.now();
  const sa = scoreAnim.current;
  if (sa.to !== st.score) {
    sa.from = sa.shown;
    sa.to = st.score;
    sa.start = now;
  }
  const dur = settings.score_countup_ms;
  const t = dur > 0 ? Math.min(1, (now - sa.start) / dur) : 1;
  sa.shown = Math.round(sa.from + (sa.to - sa.from) * easeOut(t));
  const counting = t < 1;
  const dropping = sa.to < sa.from;

  return (
    <div className="play">
      <header className="play-top">
        <div className="hud">
          <span ref={scoreEl} className={`hud-score ${counting ? (dropping ? "dropping" : "counting") : ""}`}>
            {sa.shown}
          </span>
          <span className="hud-label">points</span>
        </div>
        <div className="hud hud-mid">
          <span className="hud-round">
            Round {Math.min(roundIdx + 1, content.rounds.length)} of {content.rounds.length}
          </span>
          <span className="hud-streak-slot">
            {st.multiplier > 1 && (
              <span key={st.multiplier} className={`hud-streak ${st.multiplier >= settings.streak_max ? "maxed" : ""}`}>
                x{st.multiplier.toFixed(1)}
              </span>
            )}
            {broken && (
              <span key={broken.id} className="hud-break" aria-hidden="true">
                <span className="half top">{broken.text}</span>
                <span className="half bottom">{broken.text}</span>
              </span>
            )}
          </span>
        </div>
        <div className="play-actions">
          <SoundToggle />
          <button className={`quit ${quitArmed ? "armed" : ""}`} onClick={onQuit}>
            {quitArmed ? "Tap to quit" : "Quit"}
          </button>
        </div>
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
              ref={(el) => {
                tileEls.current[i] = el;
              }}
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
      {callout && (
        <div key={callout.id} className="callout" aria-hidden="true">
          <span className="callout-text">{callout.text}</span>
          <span className="callout-sub">{callout.sub}</span>
        </div>
      )}
      {confetti && (
        <div key={confetti.id} className="confetti" aria-hidden="true">
          {confetti.pieces.map((p, i) => (
            <span
              key={i}
              style={
                {
                  "--x": `${p.x}px`,
                  "--y": `${p.y}px`,
                  "--r": `${p.r}deg`,
                  "--d": `${p.d}ms`,
                  "--w": `${p.w}px`,
                  background: p.c,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}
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
      {flies.map((f) => (
        <span
          key={f.id}
          className="fly"
          aria-hidden="true"
          style={{ left: f.x, top: f.y, "--dx": `${f.dx}px`, "--dy": `${f.dy}px` } as React.CSSProperties}
        >
          {f.text}
        </span>
      ))}
      {props.admin && <p className="admin-note">Admin playtest: not ranked.</p>}
    </div>
  );
}

function makeConfetti(n: number): Confetti["pieces"] {
  return Array.from({ length: n }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
    const speed = 140 + Math.random() * 200;
    return {
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed,
      r: (Math.random() - 0.5) * 900,
      c: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      d: Math.random() * 120,
      w: 6 + Math.random() * 6,
    };
  });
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
          <SoundToggle className="inline" />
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
