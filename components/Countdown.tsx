"use client";

import { useEffect, useState } from "react";
import { msToNextDayET } from "@/lib/time";

export default function Countdown() {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(msToNextDayET());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  if (ms === null) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return (
    <span className="tabular">
      {h > 0 ? `${h} h ` : ""}
      {m} min {h === 0 ? `${s} s` : ""}
    </span>
  );
}
