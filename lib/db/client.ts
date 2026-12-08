import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

type DB = ReturnType<typeof drizzle<typeof schema>>;

const g = globalThis as unknown as { __tapDb?: DB; __tapSql?: ReturnType<typeof postgres> };

export function db(): DB {
  if (!g.__tapDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set.");
    g.__tapSql = postgres(url, { prepare: false, max: 5, idle_timeout: 20 });
    g.__tapDb = drizzle(g.__tapSql, { schema });
  }
  return g.__tapDb;
}

export { schema };
