"use client";

import { useLayoutEffect, useRef } from "react";

/** A word that never wraps: it shrinks its font until it fits the tile's width. */
export default function FitWord({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = "";
      const cs = getComputedStyle(box);
      const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 6;
      const need = el.scrollWidth;
      if (need > avail && avail > 0) {
        const base = parseFloat(getComputedStyle(el).fontSize);
        el.style.fontSize = `${Math.max(8, Math.floor(base * (avail / need) * 10) / 10)}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={ref} className={`word ${className}`}>
      {text}
    </span>
  );
}
