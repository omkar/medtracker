import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

/**
 * GET /api/labels/[id]/barcode: is the barcode on the person's bottle the one
 * this label carries? Offline against the saved labels (277703 Hair/Skin/Nails
 * Ultra, 271359 B-Complex).
 */

const ask = (id: string, code: string) =>
  GET(new NextRequest(`http://localhost/api/labels/${id}/barcode?code=${encodeURIComponent(code)}`), { params: Promise.resolve({ id }) });

beforeEach(() => { process.env.LABEL_DATABASE = "fixtures"; });
afterEach(() => { delete process.env.LABEL_DATABASE; });

describe("GET /api/labels/[id]/barcode", () => {
  it("answers a match for the label's own barcode, however it is typed", async () => {
    for (const code of ["766298013572", "0766298013572", "7 66298 01357 2"]) {
      const res = await ask("277703", code);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "match" });
    }
  });

  it("names the label a different barcode belongs to", async () => {
    const res = await ask("277703", "031604013387");
    const body = await res.json();
    expect(body.status).toBe("different");
    expect(body.others.map((hit: { id: string; name: string }) => [hit.id, hit.name])).toEqual([["271359", "B-Complex"]]);
  });

  it("says so when no label carries the barcode", async () => {
    const res = await ask("277703", "305734181934");
    expect(await res.json()).toEqual({ status: "unknown" });
  });

  it("refuses something that is not a barcode number, and an unknown label", async () => {
    expect((await ask("277703", "12345")).status).toBe(400);
    expect((await ask("277703", "")).status).toBe(400);
    expect((await ask("999999999", "766298013572")).status).toBe(404);
  });
});
