/**
 * Neon Postgres client wired through Drizzle (§7). Lazy: the connection is only
 * created on first use so the module imports cleanly in environments without a
 * `DATABASE_URL` (fixtures, unit tests, build-time analysis — everything must
 * run with no keys).
 *
 * `Db` is the driver-agnostic Drizzle handle the persistence layer accepts. The
 * server store is written against it so production (Neon HTTP) and the offline
 * round-trip test (PGlite) share one implementation.
 */
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set — server persistence is unavailable; " +
        "signed-out users fall back to localStorage (§7).",
    );
  }
  cached = drizzle(neon(url), { schema });
  return cached;
}

export { schema };
