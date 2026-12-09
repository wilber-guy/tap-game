// Game sounds, synthesized with Web Audio so there are no files to load and
// nothing to lag on rapid taps. Browsers (iPhone Safari especially) only allow
// audio after a user gesture, so call unlock() from a tap or click handler.
// A document-level listener also unlocks on any touchend or click, since iOS
// does not count pointerdown as a gesture that may start audio.
//
// iPhone Safari mutes Web Audio when the ringer switch is on silent. Setting
// the page's audio session to "playback" (Safari 16.4+) lets game sounds play
// like a game app's would; the in-game mute button is the way to silence them.

const MUTE_KEY = "wordtap.muted.v1";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted: boolean | null = null;
let volume = 0.6;
const listeners = new Set<(muted: boolean) => void>();

export function isMuted(): boolean {
  if (muted === null) {
    try {
      muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

function setSession(type: "playback" | "ambient") {
  try {
    const s = (navigator as AudioSessionNav).audioSession;
    if (s && s.type !== type) s.type = type;
  } catch {
    /* not supported */
  }
}

export function setMuted(m: boolean) {
  muted = m;
  if (m) setSession("ambient");
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : volume, ctx.currentTime, 0.01);
  if (!m) unlock();
  listeners.forEach((f) => f(m));
}

export function onMuteChange(f: (muted: boolean) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** 0 to 100, from the admin setting. */
export function setVolume(pct: number) {
  volume = Math.max(0, Math.min(1, pct / 100));
  if (master && ctx && !isMuted()) master.gain.setValueAtTime(volume, ctx.currentTime);
}

/** Create or resume the audio context. Must run inside a user gesture the first time. */
export function unlock() {
  if (typeof window === "undefined") return;
  if (!isMuted()) setSession("playback");
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC({ latencyHint: "interactive" });
    } catch {
      try {
        ctx = new AC();
      } catch {
        return;
      }
    }
    master = ctx.createGain();
    master.gain.value = isMuted() ? 0 : volume;
    master.connect(ctx.destination);
    // Older iOS only unlocks after something plays inside the gesture.
    const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(master);
    src.start();
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

// Unlock on any real gesture, and wake the context after the page was hidden
// or a call interrupted it ("interrupted" state on iOS).
if (typeof document !== "undefined") {
  const onGesture = () => unlock();
  for (const ev of ["touchend", "click", "keydown"]) document.addEventListener(ev, onGesture, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
  });
}

function ready(): AudioContext | null {
  if (!ctx || !master || isMuted()) return null;
  if (ctx.state !== "running") {
    void ctx.resume().catch(() => {});
    return null;
  }
  return ctx;
}

function tone(c: AudioContext, opts: { type: OscillatorType; from: number; to?: number; at?: number; dur: number; gain: number; attack?: number }) {
  const t = c.currentTime + (opts.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.from, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + opts.dur);
  const a = opts.attack ?? 0.004;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  osc.connect(g).connect(master!);
  osc.start(t);
  osc.stop(t + opts.dur + 0.02);
}

// Major pentatonic steps: every note sounds good after the one before it.
const PENTA = [0, 2, 4, 7, 9];
const BASE_HZ = 523.25; // C5
const MAX_STEP = 12; // two octaves of pentatonic, then it holds at the top

function pentatonicHz(step: number): number {
  const s = Math.max(0, Math.min(MAX_STEP, step));
  const semis = 12 * Math.floor(s / PENTA.length) + PENTA[s % PENTA.length];
  return BASE_HZ * 2 ** (semis / 12);
}

/** Correct tap. Pitch climbs with the streak (1 for the first tap of a streak). */
export function playPop(streak: number) {
  const c = ready();
  if (!c) return;
  const hz = pentatonicHz(streak - 1);
  tone(c, { type: "sine", from: hz * 1.5, to: hz, dur: 0.12, gain: 0.5 });
  tone(c, { type: "triangle", from: hz * 2, dur: 0.07, gain: 0.12 });
}

/** Wrong tap: a dull low thud. */
export function playThud() {
  const c = ready();
  if (!c) return;
  tone(c, { type: "sine", from: 150, to: 55, dur: 0.22, gain: 0.7 });
  if (noise) {
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(f).connect(g).connect(master!);
    src.start(t);
    src.stop(t + 0.13);
  }
}

/** Streak milestone: a quick rising sparkle. */
export function playMilestone() {
  const c = ready();
  if (!c) return;
  [0, 4, 7].forEach((semi, i) =>
    tone(c, { type: "triangle", from: 1046.5 * 2 ** (semi / 12), at: i * 0.05, dur: 0.14, gain: 0.22 }),
  );
}

/** Streak lost: a short falling slide. */
export function playBreak() {
  const c = ready();
  if (!c) return;
  tone(c, { type: "sawtooth", from: 440, to: 150, at: 0.04, dur: 0.25, gain: 0.08 });
}

/** Round cleared: a bright arpeggio. */
export function playChime() {
  const c = ready();
  if (!c) return;
  [0, 4, 7, 12, 16].forEach((semi, i) => {
    const hz = 523.25 * 2 ** (semi / 12);
    tone(c, { type: "sine", from: hz, at: i * 0.07, dur: 0.5, gain: 0.35 });
    tone(c, { type: "triangle", from: hz * 2, at: i * 0.07, dur: 0.25, gain: 0.06 });
  });
}

/** Last-seconds clock tick; urgency 0 to 1 raises the pitch a little. */
export function playTick(urgency: number) {
  const c = ready();
  if (!c) return;
  const u = Math.max(0, Math.min(1, urgency));
  tone(c, { type: "square", from: 1400 + 500 * u, dur: 0.03, gain: 0.07 + 0.05 * u, attack: 0.001 });
}
