import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.fn();
vi.mock("@/lib/extraction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/extraction")>();
  return { ...actual, getLabelExtractor: () => ({ read }) };
});

import {
  EXTRACT_CLIENT_RULE,
  EXTRACT_GLOBAL_RULE,
  EXTRACT_MAX_BODY_BYTES,
  extractClientLimiter,
  extractGlobalLimiter,
} from "@/lib/extraction/requestGuard";

import { POST } from "./route";

/**
 * POST /api/extract guards: a body size cap always, and per-client plus global
 * rate limits when a live key makes every call cost money. Fixture mode stays
 * open so the offline baseline and e2e never meet a limit.
 */

function post(body: unknown, ip = "203.0.113.7", extraHeaders: Record<string, string> = {}) {
  return new Request("http://localhost/api/extract", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip, ...extraHeaders },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const PHOTO = { imageBase64: "aGVsbG8=", mediaType: "image/png" };
let savedKey: string | undefined;
let savedReader: string | undefined;

beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY;
  extractClientLimiter.reset();
  extractGlobalLimiter.reset();
  savedReader = process.env.LABEL_READER;
  delete process.env.LABEL_READER;
  read.mockReset();
  read.mockResolvedValue({ extraction: { stub: true }, evidence: { serving: null, turn: 0, boxes: {} } });
});

afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
  if (savedReader === undefined) delete process.env.LABEL_READER;
  else process.env.LABEL_READER = savedReader;
});

describe("POST /api/extract body cap", () => {
  it("refuses a body over the cap with 413 and never calls the extractor", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const huge = { ...PHOTO, imageBase64: "A".repeat(EXTRACT_MAX_BODY_BYTES) };
    const res = await POST(post(huge));
    expect(res.status).toBe(413);
    expect(read).not.toHaveBeenCalled();
  });

  it("caps fixture mode too", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(post("{}", undefined, { "content-length": String(EXTRACT_MAX_BODY_BYTES + 1) }));
    expect(res.status).toBe(413);
  });

  it("still answers 400 for a body that is not JSON", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(post("{nope"));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/extract rate limits (live key)", () => {
  it("allows a client its quota, then answers 429 with Retry-After", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    for (let i = 0; i < EXTRACT_CLIENT_RULE.limit; i++) {
      expect((await POST(post(PHOTO))).status).toBe(200);
    }
    const refused = await POST(post(PHOTO));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(read).toHaveBeenCalledTimes(EXTRACT_CLIENT_RULE.limit);

    // Another client is unaffected.
    expect((await POST(post(PHOTO, "198.51.100.9"))).status).toBe(200);
  });

  it("caps all clients together", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    for (let i = 0; i < EXTRACT_GLOBAL_RULE.limit; i++) {
      expect((await POST(post(PHOTO, `10.0.${Math.floor(i / 200)}.${i % 200}`))).status).toBe(200);
    }
    expect((await POST(post(PHOTO, "192.0.2.1"))).status).toBe(429);
  });

  it("does not rate-limit fixture mode", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    for (let i = 0; i < EXTRACT_CLIENT_RULE.limit + 5; i++) {
      expect((await POST(post({ fixtureKey: "any" }))).status).toBe(200);
    }
  });
});

describe("POST /api/extract readers", () => {
  it("answers the read with where its lines were seen, and which reader read it", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const res = await POST(post(PHOTO));
    expect(await res.json()).toEqual({ extraction: { stub: true }, evidence: { serving: null, turn: 0, boxes: {} }, extractor: "claude" });
    expect(read).toHaveBeenCalledWith({ imageBase64: PHOTO.imageBase64, mediaType: "image/png" });
  });

  it("reads with the local Claude Code when asked to, under the same limits as a key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    process.env.LABEL_READER = "claude-code";
    const first = await POST(post(PHOTO));
    expect((await first.json()).extractor).toBe("claude-code");
    // A live reader needs the photo itself.
    expect((await POST(post({ mediaType: "image/png" }))).status).toBe(400);
    for (let i = 2; i < EXTRACT_CLIENT_RULE.limit; i++) await POST(post(PHOTO));
    expect((await POST(post(PHOTO))).status).toBe(429);
  });

  it("answers a named sample label from the samples, whichever reader is live", async () => {
    for (const env of [{ ANTHROPIC_API_KEY: "test-key" }, { LABEL_READER: "claude-code" }]) {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.LABEL_READER;
      Object.assign(process.env, env);
      const res = await POST(post({ imageBase64: "", mediaType: "image/png", fixtureKey: "hsn-bottle" }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.extractor).toBe("fixture");
      expect(body.evidence.serving).toEqual({ quantity: 2, unit: "capsule" });
    }
    // The live reader was never asked, and a photo is never answered with a sample.
    expect(read).not.toHaveBeenCalled();
    await POST(post({ ...PHOTO, fixtureKey: "hsn-bottle" }));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("never answers a real photo with a sample label when no reader is live", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(post(PHOTO));
    expect(res.status).toBe(503);
    expect(read).not.toHaveBeenCalled();
    process.env.LABEL_READER = "off";
    expect((await POST(post(PHOTO))).status).toBe(503);
  });

  it("passes a reader's plain message on when a read fails", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    read.mockRejectedValueOnce(new Error("Claude Code isn't signed in on this computer."));
    const res = await POST(post(PHOTO));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Claude Code isn't signed in on this computer." });
  });
});
