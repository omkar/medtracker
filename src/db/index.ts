/**
 * medtracker persistence layer entry point (§6, §7). Drizzle tables, the lazy
 * Neon client, and the `Db` handle type.
 */
export * as schema from "./schema";
export * from "./client";
export {
  person,
  product,
  regimen,
  substanceRegistry,
  interactionRule,
  sheetSnapshot,
  labelExtraction,
  user,
  session,
  account,
  verification,
} from "./schema";
