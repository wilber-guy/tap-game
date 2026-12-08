"use client";

import { useState, useTransition } from "react";
import { saveSiteAction } from "@/app/admin/actions";
import { DRAFT_EFFORTS, DRAFT_MODELS, type SiteSettings } from "@/lib/settings-defs";

export default function SiteCard({ saved, betaPasswordSet, apiKeySet }: { saved: SiteSettings; betaPasswordSet: boolean; apiKeySet: boolean }) {
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const changed = JSON.stringify(draft) !== JSON.stringify(base);
  const set = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setMsg(null);
  };
  return (
    <section className="acard">
      <h2>Site</h2>
      <div className="setting-row">
        <span className="key">Beta password</span>
        <div className="seg">
          {[true, false].map((b) => (
            <button type="button" key={String(b)} aria-pressed={draft.beta_password_on === b} onClick={() => set("beta_password_on", b)}>
              {b ? "On" : "Off"}
            </button>
          ))}
        </div>
        <span className="help">
          {draft.beta_password_on ? "Players enter the beta password before they play." : "Anyone with the link can play."}
          {draft.beta_password_on && !betaPasswordSet && (
            <span className="bad"> No BETA_PASSWORD is set, so only the admin password opens the game. Add it in the hosting settings and redeploy.</span>
          )}
        </span>
      </div>
      <div className="setting-row">
        <span className="key">Open puzzles</span>
        <div className="seg">
          {[true, false].map((b) => (
            <button type="button" key={String(b)} aria-pressed={draft.open_puzzles === b} onClick={() => set("open_puzzles", b)}>
              {b ? "On" : "Off"}
            </button>
          ))}
        </div>
        <span className="help">{draft.open_puzzles ? "Players can open scheduled puzzles for coming days too. For beta testers." : "Players only get today and earlier days."}</span>
      </div>
      <div className="setting-row">
        <span className="key">Drafting model</span>
        <select value={draft.draft_model} onChange={(e) => set("draft_model", e.target.value)}>
          {DRAFT_MODELS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <span className="help">Default model for new AI drafts and for filling the buffer.</span>
      </div>
      <div className="setting-row">
        <span className="key">Drafting effort</span>
        <div className="seg">
          {DRAFT_EFFORTS.map((e) => (
            <button type="button" key={e} aria-pressed={draft.draft_effort === e} onClick={() => set("draft_effort", e)}>
              {e}
            </button>
          ))}
        </div>
        <span className="help">
          Higher effort thinks longer and costs more.
          {!apiKeySet && <span className="bad"> No ANTHROPIC_API_KEY is set, so drafting is off.</span>}
        </span>
      </div>
      <div className="actions">
        <button
          className="abtn"
          disabled={!changed || pending}
          onClick={() =>
            start(async () => {
              const r = await saveSiteAction(draft as unknown as Record<string, unknown>);
              setMsg(r);
              if (r.ok) setBase(draft);
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <span className={msg?.ok ? "good" : "bad"} aria-live="polite">
          {msg?.message}
        </span>
      </div>
    </section>
  );
}
