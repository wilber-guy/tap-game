"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { scheduleAction } from "@/app/admin/actions";

/** Pick an accepted puzzle for a date from the Schedule tab. */
export default function AssignDay({ day, options, current }: { day: string; options: { id: number; label: string }[]; current?: number | null }) {
  const [id, setId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const choices = options.filter((o) => o.id !== current);
  if (!choices.length) return null;
  return (
    <span className="actions">
      <select value={id} onChange={(e) => setId(e.target.value)} style={{ padding: 5, borderRadius: 8, border: "1px solid #c9d6c7", maxWidth: 220 }}>
        <option value="">{current ? "Swap for…" : "Pick a puzzle…"}</option>
        {choices.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        className="abtn quiet small"
        disabled={pending || !id}
        onClick={() =>
          start(async () => {
            setMsg(await scheduleAction(Number(id), day));
            setId("");
            router.refresh();
          })
        }
      >
        {pending ? "Working…" : "Schedule"}
      </button>
      {msg && !msg.ok && <span className="bad">{msg.message}</span>}
    </span>
  );
}
