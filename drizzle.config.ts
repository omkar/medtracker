import { defineConfig } from "drizzle-kit";

/**
 * Drizzle Kit config (§7). `db:generate` reads the schema and emits committed
 * migrations into `./drizzle` — it does not connect to a database, so
 * migrations are generated offline with no keys. `db:migrate` applies them and
 * needs `DATABASE_URL` (Neon).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://localhost:5432/medtracker",
  },
  strict: true,
  verbose: true,
});
