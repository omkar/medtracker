import { describe, expect, it } from "vitest";

import { clientKey, createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("allows up to the limit inside a window, then refuses with a retry time", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 }, () => now);
    expect(limiter.check("a").ok).toBe(true);
    now = 10_000;
    expect(limiter.check("a").ok).toBe(true);
    expect(limiter.check("a").ok).toBe(true);
    const refused = limiter.check("a");
    expect(refused).toEqual({ ok: false, retryAfterSeconds: 50 });
  });

  it("slides: a slot frees once the oldest hit leaves the window", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1_000 }, () => now);
    limiter.check("a");
    now = 500;
    limiter.check("a");
    expect(limiter.check("a").ok).toBe(false);
    now = 1_001;
    expect(limiter.check("a").ok).toBe(true);
    expect(limiter.check("a").ok).toBe(false);
  });

  it("counts each key separately, and refused attempts do not extend the wait", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 }, () => now);
    expect(limiter.check("a").ok).toBe(true);
    expect(limiter.check("b").ok).toBe(true);
    now = 900;
    expect(limiter.check("a").ok).toBe(false);
    now = 1_001;
    expect(limiter.check("a").ok).toBe(true);
  });

  it("reset clears every count", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 }, () => 0);
    limiter.check("a");
    limiter.reset();
    expect(limiter.check("a").ok).toBe(true);
  });
});

describe("clientKey", () => {
  it("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(clientKey(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientKey(new Headers({ "x-forwarded-for": " 2.2.2.2 , 3.3.3.3" }))).toBe("2.2.2.2");
    expect(clientKey(new Headers())).toBe("unknown");
  });
});
