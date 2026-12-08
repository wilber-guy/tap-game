"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePuzzleAction } from "@/app/admin/actions";
import type { PuzzleContent } from "@/lib/game/types";

interface Props {
  id: number;
  content: PuzzleContent;
  theme: string;
  notes: string;
  targetDate: string | null;
  threshold: number;
  ceiling: number;
  locked: boolean;
}

export default function PuzzleEditor(props: Props) {
  const [c, setC] = useState<PuzzleContent>(props.content);
  const [theme, setTheme] = useState(props.theme);
  const [notes, setNotes] = useState(props.notes);
  const [targetDate, setTargetDate] = useState(props.targetDate ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [filter, setFilter] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty =
    JSON.stringify(c) !== JSON.stringify(props.content) || theme !== props.theme || notes !== props.notes || (targetDate || null) !== props.targetDate;

  const byId = useMemo(() => new Map(c.words.map((w) => [w.id, w])), [c.words]);
  const counts = c.rounds.map((_, r) => c.words.filter((w) => (w.fits[r] ?? 0) >= props.threshold).length);

  const setFit = (wid: number, r: number, v: string) => {
    const n = v === "" ? 0 : Number(v);
    setC((p) => ({ ...p, words: p.words.map((w) => (w.id === wid ? { ...w, fits: w.fits.map((f, i) => (i === r ? n : f)) } : w)) }));
  };
  const setWord = (wid: number, patch: Partial<{ text: string; round: number }>) =>
    setC((p) => ({ ...p, words: p.words.map((w) => (w.id === wid ? { ...w, ...patch } : w)) }));
  const removeWord = (wid: number) =>
    setC((p) => ({ ...p, words: p.words.filter((w) => w.id !== wid), start: p.start.map((x) => (x === wid ? null : x)), deck: p.deck.filter((x) => x !== wid) }));
  const addWord = () =>
    setC((p) => {
      const id = Math.max(0, ...p.words.map((w) => w.id)) + 1;
      return { ...p, words: [...p.words, { id, text: "", round: 0, fits: p.rounds.map(() => 0), lifespanOffset: 0 }], deck: [...p.deck, id] };
    });
  const setRound = (r: number, patch: Partial<{ category: string; durationS: number | null }>) =>
    setC((p) => ({ ...p, rounds: p.rounds.map((x, i) => (i === r ? { ...x, ...patch } : x)) }));

  const shownWords = c.words.filter((w) => !filter || w.text.toLowerCase().includes(filter.toLowerCase()));
  const where = (id: number) => {
    const s = c.start.indexOf(id);
    if (s >= 0) return `board ${Math.floor(s / c.cols) + 1}-${(s % c.cols) + 1}`;
    const d = c.deck.indexOf(id);
    return d >= 0 ? `deck ${d + 1}` : "—";
  };

  return (
    <>
      <section className="acard">
        <h2>Details</h2>
        <div className="tiles-row">
          <label className="field">
            <span>Theme (admin only)</span>
            <input value={theme} onChange={(e) => setTheme(e.target.value)} disabled={props.locked} />
          </label>
          <label className="field">
            <span>For date</span>
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} disabled={props.locked} />
          </label>
        </div>
        <label className="field">
          <span>Notes (never shown to players)</span>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={props.locked} />
        </label>
      </section>

      <section className="acard">
        <h2>Starting board</h2>
        <div className="tiles" style={{ gridTemplateColumns: `repeat(${c.cols}, 1fr)` }}>
          {c.start.map((id, i) => (
            <div key={i}>{id !== null ? byId.get(id)?.text : ""}</div>
          ))}
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Deck: {c.deck.length} words after the board. &quot;New layout&quot; reshuffles the board and deck from the words below.
        </p>
      </section>

      <section className="acard">
        <h2>Rounds and fits</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Fit is 0 to 1. Green cells are correct taps (at or above {props.threshold}). Red cells are arguable (between {props.ceiling} and {props.threshold}) and must be fixed.
          Blank means 0.
        </p>
        <div className="actions">
          <input className="field" placeholder="Filter words" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ padding: 6, borderRadius: 8, border: "1px solid #c9d6c7" }} />
          {!props.locked && (
            <button className="abtn quiet small" onClick={addWord}>
              Add word
            </button>
          )}
          <span className="muted small">{c.words.length} words</span>
        </div>
        <div className="table-wrap" style={{ maxHeight: "70vh" }}>
          <table className="atable fit-table">
            <thead>
              <tr>
                <th>Word</th>
                <th>Picked for</th>
                <th>Where</th>
                {c.rounds.map((r, i) => (
                  <th key={i} className="rot">
                    <input
                      value={r.category}
                      onChange={(e) => setRound(i, { category: e.target.value })}
                      disabled={props.locked}
                      style={{ width: 90 }}
                      title={`Round ${i + 1}`}
                    />
                    <div className="small">
                      {counts[i]} match · {""}
                      <input
                        type="number"
                        placeholder="sec"
                        value={r.durationS ?? ""}
                        onChange={(e) => setRound(i, { durationS: e.target.value ? Number(e.target.value) : null })}
                        disabled={props.locked}
                        style={{ width: 48 }}
                        title="Round length override in seconds"
                      />
                    </div>
                  </th>
                ))}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shownWords.map((w) => (
                <tr key={w.id}>
                  <td>
                    <input value={w.text} onChange={(e) => setWord(w.id, { text: e.target.value })} disabled={props.locked} style={{ width: 110 }} />
                  </td>
                  <td>
                    <select value={w.round} onChange={(e) => setWord(w.id, { round: Number(e.target.value) })} disabled={props.locked}>
                      {c.rounds.map((r, i) => (
                        <option key={i} value={i}>
                          {i + 1}. {r.category}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="small muted">{where(w.id)}</td>
                  {c.rounds.map((_, r) => {
                    const f = w.fits[r] ?? 0;
                    const cls = f >= props.threshold ? "in" : f > props.ceiling ? "arg" : "";
                    return (
                      <td key={r} className={`fit ${cls}`}>
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={1}
                          value={f ? String(f) : ""}
                          onChange={(e) => setFit(w.id, r, e.target.value)}
                          disabled={props.locked}
                        />
                      </td>
                    );
                  })}
                  <td>
                    {!props.locked && (
                      <button className="abtn quiet small" onClick={() => removeWord(w.id)} title="Remove word">
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!props.locked && (
        <div className="acard" style={dirty ? { position: "sticky", bottom: 10 } : undefined}>
          <div className="actions">
            <button
              className="abtn"
              disabled={!dirty || pending}
              onClick={() =>
                start(async () => {
                  const r = await savePuzzleAction(props.id, c, { theme, notes, targetDate: targetDate || null });
                  setMsg(r);
                  router.refresh();
                })
              }
            >
              {pending ? "Saving…" : "Save changes"}
            </button>
            <button className="abtn quiet" disabled={!dirty || pending} onClick={() => { setC(props.content); setTheme(props.theme); setNotes(props.notes); setTargetDate(props.targetDate ?? ""); }}>
              Undo changes
            </button>
            <span className={msg?.ok ? "good" : "bad"}>{msg?.message ?? (dirty ? "Unsaved changes. Checks run when you save." : "")}</span>
          </div>
        </div>
      )}
    </>
  );
}
