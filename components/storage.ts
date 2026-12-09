// localStorage access that never throws, so the game works without storage.

export interface PlayedSummary {
  score: number;
  roundsPlayed: number;
  correct: number;
  wrong: number;
  bestStreak: number;
  at: number;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function getPlayerId(): string {
  let id = read("wordtap.player.v1");
  if (!id) {
    id = crypto.randomUUID();
    write("wordtap.player.v1", id);
  }
  return id;
}

export function getName(): string | null {
  return read("wordtap.name.v1");
}
export function setName(name: string) {
  write("wordtap.name.v1", name.slice(0, 24));
}

export function loadPlayed(puzzleId: number): PlayedSummary | null {
  try {
    const all = JSON.parse(read("wordtap.played.v1") ?? "{}") as Record<string, PlayedSummary>;
    return all[puzzleId] ?? null;
  } catch {
    return null;
  }
}
export function savePlayed(puzzleId: number, s: PlayedSummary) {
  try {
    const all = JSON.parse(read("wordtap.played.v1") ?? "{}") as Record<string, PlayedSummary>;
    all[puzzleId] = s;
    write("wordtap.played.v1", JSON.stringify(all));
  } catch {
    /* ignore */
  }
}
export function loadAllPlayed(): Record<string, PlayedSummary> {
  try {
    return JSON.parse(read("wordtap.played.v1") ?? "{}") as Record<string, PlayedSummary>;
  } catch {
    return {};
  }
}
