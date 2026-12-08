import "server-only";
import { inArray, sql } from "drizzle-orm";
import { db, schema } from "../db/client.ts";
import {
  CREATION_DEFS,
  GAMEPLAY_DEFS,
  parseLenient,
  parseSite,
  type CreationSettings,
  type GameplaySettings,
  type SiteSettings,
} from "../settings-defs.ts";

export interface AllSettings {
  gameplay: GameplaySettings;
  creation: CreationSettings;
  site: SiteSettings;
}

export async function getSettings(): Promise<AllSettings> {
  const rows = await db()
    .select()
    .from(schema.settings)
    .where(inArray(schema.settings.key, ["gameplay", "creation", "site"]));
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    gameplay: parseLenient<GameplaySettings>(GAMEPLAY_DEFS, by.gameplay),
    creation: parseLenient<CreationSettings>(CREATION_DEFS, by.creation),
    site: parseSite(by.site),
  };
}

/** Fail closed: the beta password stays on if settings cannot be read. */
export async function betaPasswordOn(): Promise<boolean> {
  try {
    return (await getSettings()).site.beta_password_on;
  } catch {
    return true;
  }
}

export async function saveSettings(key: "gameplay" | "creation" | "site", value: unknown) {
  await db()
    .insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: sql`now()` } });
}
