"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { dismissJobAction, fillBufferAction, startDraftAction } from "@/app/admin/actions";
import { DRAFT_EFFORTS, DRAFT_MODELS } from "@/lib/settings-defs";

interface Job {
  id: string;
  status: string;
  input: { targetDate: string | null; direction: string; model: string; effort: string };
  progress: { stage?: string; chars?: number; words?: number; seconds?: number };
  result: { puzzleId?: number; usd?: number; problems?: number; dropped?: number } | null;
  error: string | null;
  categories: string[] | null;
  createdAt: string;
  finishedAt: string | null;
}

// Rough cost estimate: about 4k input and 20k output tokens per draft (thinking included).
const EST: Record<string, number> = { "claude-opus-5-5": 0.42, "claude-sonnet-5-5": 0.21, "claude-haiku-5-5": 0.011 };

export default function DraftPanel({ defaultDate, defaultModel, defaultEffort, apiKeySet, bufferDays }: { defaultDate: string; defaultModel: string; defaultEffort: string; apiKeySet: boolean; bufferDays: number }) {
  const [targetDate, setTargetDate] = useState(defaultDate);
  const [direction, setDirection] = useState("");
  const [model, setModel] = useState(defaultModel);
  const [effort, setEffort] = useState(defaultEffort);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [clock, setClock] = useState({ now: Date.now(), skew: 0 });
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/jobs", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setJobs(d.jobs);
      setClock({ now: Date.now(), skew: d.now - Date.now() });
    } catch {
      /* keep polling */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 1500);
    const c = setInterval(() => setClock((x) => ({ ...x, now: Date.now() })), 1000);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, [load]);

  return (
    <>
      <section className="acard">
        <h2>Draft a puzzle with a model</h2>
        {!apiKeySet && <p className="bad">No ANTHROPIC_API_KEY is set, so drafting is off. Add it in the Vercel project settings and redeploy.</p>}
        <div className="tiles-row">
          <label className="field">
            <span>For date</span>
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Model</span>
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {DRAFT_MODELS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Effort</span>
            <select value={effort} onChange={(e) => setEffort(e.target.value)}>
              {DRAFT_EFFORTS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Direction (optional)</span>
          <textarea rows={2} placeholder="No direction" value={direction} onChange={(e) => setDirection(e.target.value)} maxLength={500} />
        </label>
        <div className="actions">
          <button
            className="abtn"
            disabled={pending || !apiKeySet}
            onClick={() =>
              start(async () => {
                const r = await startDraftAction({ targetDate: targetDate || null, direction, model, effort });
                setMsg(r);
                void load();
              })
            }
          >
            Draft
          </button>
          <button
            className="abtn quiet"
            disabled={pending || !apiKeySet}
            onClick={() =>
              start(async () => {
                setMsg(await fillBufferAction());
                void load();
              })
            }
          >
            Fill empty days in the next {bufferDays}
          </button>
          <span className="muted small">About ${(EST[model] ?? 0).toFixed(2)} a draft. Up to 6 at once.</span>
          {msg && <span className={msg.ok ? "good" : "bad"}>{msg.message}</span>}
        </div>
      </section>

      <section className="acard">
        <h2>Drafts</h2>
        {jobs.length === 0 ? (
          <p className="admin-notice">No drafts yet. Each draft shows here while it is written, then links to the new puzzle with its cost.</p>
        ) : (
          <div className="table-wrap">
            <table className="atable">
              <thead>
                <tr>
                  <th>Started</th>
                  <th>For date</th>
                  <th>Model</th>
                  <th>Status</th>
                  <th>Cost</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => {
                  const elapsed = Math.round((clock.now + clock.skew - Date.parse(j.createdAt)) / 1000);
                  return (
                    <tr key={j.id}>
                      <td className="small">{new Date(j.createdAt).toLocaleString()}</td>
                      <td>{j.input.targetDate ?? "—"}</td>
                      <td className="small">
                        {j.input.model} · {j.input.effort}
                        {j.input.direction && <div className="muted">“{j.input.direction}”</div>}
                      </td>
                      <td>
                        {j.status === "running" && (
                          <span>
                            {j.progress.stage === "writing" && j.progress.chars ? `Writing… ${j.progress.words ?? 0} words` : "Thinking…"} {elapsed}s
                          </span>
                        )}
                        {j.status === "done" && j.result?.puzzleId && (
                          <Link href={`/admin/puzzles/${j.result.puzzleId}`}>
                            Puzzle #{j.result.puzzleId}
                            {j.result.problems ? ` · ${j.result.problems} problems` : " · passes"}
                          </Link>
                        )}
                        {j.status === "done" && j.categories && (
                          <div className="muted small">{j.categories.join(" · ")}</div>
                        )}
                        {j.status === "failed" && <span className="bad">{j.error}</span>}
                        {j.status === "stale" && <span className="bad">This job stopped responding. Whatever it finished was kept.</span>}
                        {j.status === "stopped" && <span className="muted">Dismissed</span>}
                      </td>
                      <td className="tabular">{j.result?.usd !== undefined ? `$${j.result.usd.toFixed(3)}` : ""}</td>
                      <td>
                        {j.status !== "running" && (
                          <button className="abtn quiet small" onClick={() => start(async () => { await dismissJobAction(j.id); void load(); })}>
                            Dismiss
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
