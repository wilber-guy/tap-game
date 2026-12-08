"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** A button that runs a server action, shows its message, and refreshes the page. */
export default function ActionButton({
  run,
  label,
  confirm,
  className = "abtn quiet small",
}: {
  run: () => Promise<{ ok: boolean; message: string } | void>;
  label: string;
  confirm?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [armed, setArmed] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const router = useRouter();
  return (
    <span className="actions">
      <button
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirm && !armed) {
            setArmed(true);
            setTimeout(() => setArmed(false), 3000);
            return;
          }
          setArmed(false);
          start(async () => {
            const r = await run();
            if (r) setMsg(r);
            router.refresh();
          });
        }}
      >
        {pending ? "Working…" : armed ? confirm : label}
      </button>
      {msg && <span className={msg.ok ? "good" : "bad"}>{msg.message}</span>}
    </span>
  );
}
