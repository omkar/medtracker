import { afterEach, describe, expect, it, vi } from "vitest";
import scanFixture from "./fixtures/scan-pdf.json" with { type: "json" };
import { extractJpeg, getLabelScan } from "./scan";

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

/** A stand-in JPEG: the start and end markers around some filler. */
function jpeg(length: number): Uint8Array {
  const data = new Uint8Array(length).fill(0x41);
  data.set([0xff, 0xd8, 0xff, 0xe0]);
  data.set([0xff, 0xd9], length - 2);
  return data;
}

function imageObject(data: Uint8Array, length: string, lineEnd = "\n"): Uint8Array {
  return join(bytes(`2 0 obj\n<</Type /XObject\n/Subtype /Image\n/Filter /DCTDecode\n/Width 4\n/Height 4\n/Length ${length}>>\nstream${lineEnd}`), data, bytes("\nendstream\nendobj\n"));
}

describe("extractJpeg", () => {
  it("lifts the picture out of the one-image PDF the label database serves", () => {
    const pdf = Buffer.from(scanFixture.pdfBase64, "base64");
    const found = extractJpeg(pdf);
    expect(found).toHaveLength(scanFixture.jpegBytes);
    expect([...found!.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect([...found!.subarray(-2)]).toEqual([0xff, 0xd9]);
  });

  it("reads to the declared length even when the picture contains the word endstream", () => {
    const data = jpeg(64);
    data.set(bytes("endstream"), 20);
    expect(extractJpeg(join(bytes("%PDF-1.3\n"), imageObject(data, "64")))).toEqual(data);
    expect(extractJpeg(join(bytes("%PDF-1.3\n"), imageObject(data, "64", "\r\n")))).toEqual(data);
  });

  it("falls back to the end of the stream when the length lives in another object", () => {
    const data = jpeg(40);
    expect(extractJpeg(join(bytes("%PDF-1.3\n"), imageObject(data, "5 0 R"), bytes("5 0 obj\n40\nendobj\n")))).toEqual(data);
  });

  it("takes the largest picture when a PDF holds several", () => {
    const pdf = join(bytes("%PDF-1.3\n"), imageObject(jpeg(30), "30"), imageObject(jpeg(90), "90"), imageObject(jpeg(50), "50"));
    expect(extractJpeg(pdf)).toHaveLength(90);
  });

  it("finds nothing in a PDF drawn without a stored JPEG, or cut short", () => {
    expect(extractJpeg(bytes("%PDF-1.4\n1 0 obj\n<</Filter /FlateDecode /Length 3>>\nstream\nabc\nendstream\nendobj\n"))).toBeNull();
    expect(extractJpeg(bytes("2 0 obj\n<</Filter /DCTDecode /Length 9>>\nstream\nnot a jpg\nendstream"))).toBeNull();
    expect(extractJpeg(imageObject(jpeg(40), "4000"))).toBeNull();
    expect(extractJpeg(new Uint8Array())).toBeNull();
  });
});

describe("getLabelScan", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("answers offline with the stand-in scan for a saved label only", async () => {
    vi.stubEnv("LABEL_DATABASE", "fixtures");
    const scan = await getLabelScan("277703");
    expect(scan.status).toBe("ok");
    expect(await getLabelScan("999999999")).toEqual({ status: "missing" });
    expect(await getLabelScan("../277703")).toEqual({ status: "missing" });
  });

  it("asks the database only for a numeric id, and reports what it got", async () => {
    vi.stubEnv("LABEL_DATABASE", "");
    const pdf = Buffer.from(scanFixture.pdfBase64, "base64");
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/1.pdf")) return new Response(pdf);
      if (url.endsWith("/2.pdf")) return new Response("<Error/>", { status: 403 });
      if (url.endsWith("/3.pdf")) return new Response("%PDF-1.4 drawn, no stored picture");
      return new Response("down", { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    expect((await getLabelScan("1")).status).toBe("ok");
    expect(fetchMock).toHaveBeenLastCalledWith("https://api.ods.od.nih.gov/dsld/s3/pdf/1.pdf", expect.anything());
    expect(await getLabelScan("2")).toEqual({ status: "missing" });
    expect(await getLabelScan("3")).toEqual({ status: "unsupported" });
    await expect(getLabelScan("4")).rejects.toThrow(/answered 500/u);
    fetchMock.mockClear();
    expect(await getLabelScan("1; rm")).toEqual({ status: "missing" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
