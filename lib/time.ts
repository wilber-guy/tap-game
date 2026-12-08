// A "day" is a US Eastern calendar date, YYYY-MM-DD. The puzzle rolls over at midnight Eastern.

export function todayET(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
}

export function formatDay(day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** Milliseconds until the next midnight US Eastern. */
export function msToNextDayET(now: Date = new Date()): number {
  const today = todayET(now);
  const tomorrow = addDays(today, 1);
  // Find the UTC instant when Eastern time reaches tomorrow 00:00 (EST/EDT aware).
  for (const offset of [4, 5]) {
    const t = Date.parse(`${tomorrow}T0${offset}:00:00Z`);
    if (todayET(new Date(t)) === tomorrow && todayET(new Date(t - 1)) === today) return t - now.getTime();
  }
  return Date.parse(`${tomorrow}T05:00:00Z`) - now.getTime();
}
