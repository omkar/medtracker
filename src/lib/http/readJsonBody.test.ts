import { describe, expect, it } from "vitest";

import { readJsonBody } from "./readJsonBody";

function streamOf(text: string, chunkSize: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
  });
}

describe("readJsonBody", () => {
  it("parses a body under the cap", async () => {
    const request = new Request("http://x/", { method: "POST", body: JSON.stringify({ a: 1 }) });
    expect(await readJsonBody(request, 100)).toEqual({ ok: true, value: { a: 1 } });
  });

  it("refuses a declared Content-Length over the cap without reading", async () => {
    const request = new Request("http://x/", {
      method: "POST",
      body: "{}",
      headers: { "content-length": "101" },
    });
    expect(await readJsonBody(request, 100)).toEqual({ ok: false, reason: "too_large" });
  });

  it("cuts off a streamed body with no length once it passes the cap", async () => {
    const big = JSON.stringify({ imageBase64: "A".repeat(500) });
    const request = new Request("http://x/", {
      method: "POST",
      body: streamOf(big, 64),
      duplex: "half",
    } as RequestInit);
    expect(await readJsonBody(request, 100)).toEqual({ ok: false, reason: "too_large" });
  });

  it("reports invalid or empty JSON", async () => {
    const bad = new Request("http://x/", { method: "POST", body: "{nope" });
    expect(await readJsonBody(bad, 100)).toEqual({ ok: false, reason: "invalid_json" });
    const empty = new Request("http://x/", { method: "POST" });
    expect(await readJsonBody(empty, 100)).toEqual({ ok: false, reason: "invalid_json" });
  });
});
