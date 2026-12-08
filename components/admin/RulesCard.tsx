"use client";

import { useState, useTransition } from "react";
import { saveRulesAction } from "@/app/admin/actions";
import type { SettingDef } from "@/lib/settings-defs";

export default function RulesCard({
  which,
  title,
  lead,
  defs,
  saved,
}: {
  which: "gameplay" | "creation";
  title: string;
  lead: string;
  defs: readonly SettingDef[];
  saved: Record<string, unknown>;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(saved);
  const [base, setBase] = useState<Record<string, unknown>>(saved);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const changed = JSON.stringify(draft) !== JSON.stringify(base);
  const groups = [...new Set(defs.map((d) => d.group))];
  const set = (k: string, v: unknown) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setMsg(null);
  };
  return (
    <section className="acard">
      <h2>{title}</h2>
      <p className="admin-lead" style={{ margin: 0 }}>
        {lead}
      </p>
      {groups.map((g) => (
        <div key={g} style={{ display: "grid", gap: 8 }}>
          <h3>{g}</h3>
          {defs
            .filter((d) => d.group === g)
            .map((d) => {
              const v = draft[d.key];
              return (
                <div key={d.key} className={`setting-row ${JSON.stringify(v) !== JSON.stringify(base[d.key]) ? "changed" : ""}`}>
                  <span className="key">{d.key}</span>
                  {d.kind === "bool" ? (
                    <div className="seg">
                      {[true, false].map((b) => (
                        <button type="button" key={String(b)} aria-pressed={v === b} onClick={() => set(d.key, b)}>
                          {b ? "On" : "Off"}
                        </button>
                      ))}
                    </div>
                  ) : d.kind === "enum" ? (
                    <div className="seg">
                      {d.options!.map((o) => (
                        <button type="button" key={o} aria-pressed={v === o} onClick={() => set(d.key, o)}>
                          {o}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      type="number"
                      value={String(v ?? "")}
                      min={d.min}
                      max={d.max}
                      step={d.step ?? (d.kind === "int" ? 1 : 0.01)}
                      onChange={(e) => set(d.key, e.target.value === "" ? "" : Number(e.target.value))}
                    />
                  )}
                  <span className="help">
                    {d.help}. Default {String(d.default)}
                    {d.min !== undefined ? `, ${d.min} to ${d.max}` : ""}.
                  </span>
                </div>
              );
            })}
        </div>
      ))}
      <div className="actions">
        <button
          className="abtn"
          disabled={!changed || pending}
          onClick={() =>
            start(async () => {
              const r = await saveRulesAction(which, draft);
              setMsg(r);
              if (r.ok) setBase(draft);
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button className="abtn quiet" type="button" onClick={() => setDraft(Object.fromEntries(defs.map((d) => [d.key, d.default])))}>
          Reset to defaults
        </button>
        <span className={msg?.ok ? "good" : "bad"} aria-live="polite">
          {msg?.message}
        </span>
      </div>
    </section>
  );
}
