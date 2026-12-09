"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { scheduleAction } from "@/app/admin/actions";

export default function ScheduleForm({ id, defaultDay, min }: { id: number; defaultDay: string; min?: string }) {
  const [day, setDay] = useState(defaultDay);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="actions">
      <input type="date" min={min} value={day} onChange={(e) => setDay(e.target.value)} style={{ padding: 5, borderRadius: 8, border: "1px solid #c9d6c7" }} />
      <button
        className="abtn quiet small"
        disabled={pending || !day}
        onClick={() =>
          start(async () => {
            setMsg(await scheduleAction(id, day));
            router.refresh();
          })
        }
      >
        {pending ? "Working…" : "Schedule for this date"}
      </button>
      {msg && <span className={msg.ok ? "good" : "bad"}>{msg.message}</span>}
    </span>
  );
}
