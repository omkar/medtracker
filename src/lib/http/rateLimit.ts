/**
 * A sliding-window rate limiter held in process memory. It is a guard for one
 * server instance, not a shared quota: on serverless each warm instance keeps
 * its own counts and a cold start begins at zero. A shared store (Redis or a
 * platform firewall rule) is the follow-up once the app is deployed.
 */

export interface RateLimitRule {
  /** Most requests allowed inside one window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number };

export interface RateLimiter {
  /** Records one attempt for `key` and says whether it is allowed. */
  check(key: string): RateLimitResult;
  reset(): void;
}

/** Keys tracked at once; the oldest is dropped past this so memory stays bounded. */
const MAX_KEYS = 10_000;

export function createRateLimiter(rule: RateLimitRule, now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, number[]>();

  return {
    check(key) {
      const at = now();
      const since = at - rule.windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > since);
      if (recent.length >= rule.limit) {
        hits.set(key, recent);
        const retryAfterMs = recent[0]! + rule.windowMs - at;
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
      }
      recent.push(at);
      hits.delete(key);
      hits.set(key, recent);
      if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
      return { ok: true };
    },
    reset() {
      hits.clear();
    },
  };
}

/**
 * Best-effort client key. `x-real-ip` and the first `x-forwarded-for` entry are
 * set by the hosting proxy on Vercel; on a host that passes them through from
 * the client they can be forged, which is why callers pair this with a global cap.
 */
export function clientKey(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}
