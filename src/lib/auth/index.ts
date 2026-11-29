/**
 * The Better Auth instance for the app (§7). Constructed lazily so importing
 * this module never requires a database connection — the Neon handle is only
 * resolved when auth is first used at request time. Route handlers call
 * `getAuth()`; unit tests exercise `buildAuthOptions` directly.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { getDb, schema } from "../../db/client";

import { createMailer } from "./mailer";
import { buildAuthOptions } from "./options";

let cached: ReturnType<typeof betterAuth> | null = null;

export function getAuth() {
  if (cached) return cached;
  cached = betterAuth(
    buildAuthOptions({
      database: drizzleAdapter(getDb(), { provider: "pg", schema }),
      mailer: createMailer(),
    }),
  );
  return cached;
}

export { buildAuthOptions } from "./options";
export * from "./mailer";
