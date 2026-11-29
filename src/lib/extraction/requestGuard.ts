import { createRateLimiter } from "@/lib/http/rateLimit";

/**
 * Limits for POST /api/extract. A live reader spends Anthropic API credit (or
 * the developer's own Claude usage) on every call, so it is capped per client
 * and across all clients. Fixture mode costs nothing and is only size-capped,
 * so offline dev and e2e never hit a limit.
 */

/**
 * The Anthropic API takes images up to 5 MB. Base64 adds a third, so a 5 MB
 * photo is about 6.7 MB of JSON; 7 MiB leaves room for the other fields.
 */
export const EXTRACT_MAX_BODY_BYTES = 7 * 1024 * 1024;

/**
 * Live reads per client: 30 in 10 minutes. Checking one bottle takes a photo
 * per side of its label, so this is about ten bottles in a sitting.
 */
export const EXTRACT_CLIENT_RULE = { limit: 30, windowMs: 10 * 60_000 };

/** Live reads across every client: 100 an hour, a ceiling on spend. */
export const EXTRACT_GLOBAL_RULE = { limit: 100, windowMs: 60 * 60_000 };

export const extractClientLimiter = createRateLimiter(EXTRACT_CLIENT_RULE);
export const extractGlobalLimiter = createRateLimiter(EXTRACT_GLOBAL_RULE);
