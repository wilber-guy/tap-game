// Category names and variety helpers. Pure module: used by the server and by tests.

/**
 * A loose key for spotting the same category under another name:
 * lowercase, letters only, each word without a plural "s"/"es".
 * "Fruits", "fruit" and "Fruit!" share a key; "Tropical fruit" does not.
 */
export function categoryKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["a", "an", "the", "of", "things", "thing", "kinds", "kind", "types", "type"].includes(w))
    .map((w) => (w.length > 4 && w.endsWith("ies") ? w.slice(0, -3) + "y" : w.length > 3 && /(ses|xes|ches|shes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");
}

/** Broad families the drafting prompt rotates through so parallel drafts spread out. */
export const CATEGORY_FAMILIES = [
  "food and drink",
  "animals and nature",
  "places and buildings",
  "jobs and people",
  "actions you do (verbs)",
  "describing words (qualities, colors, textures, feelings)",
  "household objects",
  "sports, games and hobbies",
  "clothing and accessories",
  "transport and travel",
  "music, film and entertainment",
  "science, space and weather",
  "body and health",
  "school, work and office",
  "holidays, seasons and celebrations",
  "shapes, sizes and materials",
  "sounds and senses",
  "money, shopping and stores",
  "tools and technology",
  "things found in a specific place (beach, garage, hospital, kitchen…)",
] as const;

/** Pick n distinct families. `rand` is injectable for tests. */
export function pickFamilies(n: number, rand: () => number = Math.random): string[] {
  const pool = [...CATEGORY_FAMILIES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, Math.min(n, pool.length)));
}

export interface CategoryUse {
  label: string;
  /** The date it ran or is meant for, or when the puzzle was made. */
  day: string;
  puzzleId: number;
  status: string;
}

/** Categories in `labels` that match a recent use (same key), other than the puzzle itself. */
export function cooldownClashes(labels: string[], uses: CategoryUse[], selfId?: number): { label: string; use: CategoryUse }[] {
  const byKey = new Map<string, CategoryUse>();
  for (const u of uses) if (u.puzzleId !== selfId && !byKey.has(categoryKey(u.label))) byKey.set(categoryKey(u.label), u);
  const out: { label: string; use: CategoryUse }[] = [];
  for (const l of labels) {
    const u = byKey.get(categoryKey(l));
    if (u) out.push({ label: l, use: u });
  }
  return out;
}
