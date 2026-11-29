import scanFixture from "./fixtures/scan-pdf.json" with { type: "json" };
import { fixtureMode, getLabel } from "./dsld";
import { labelImageUrls } from "./urls";

/**
 * The scanned label as a plain image the app can show, rotate and zoom.
 *
 * DSLD publishes each scan only as a PDF, served with headers that stop a
 * browser from embedding it or reading it from another site. Since 2017 that
 * PDF is one page wrapping one JPEG, stored byte for byte, so the picture can
 * be lifted out without rendering anything. Older scans are drawn differently
 * and have no JPEG to lift; for those the viewer links to the PDF instead.
 */

/** Scans run to a couple of megabytes; anything far beyond that is not one. */
const MAX_PDF_BYTES = 30 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;

const latin1 = new TextDecoder("latin1");

function indexOf(bytes: Uint8Array, text: string, from = 0): number {
  const first = text.charCodeAt(0);
  outer: for (let i = bytes.indexOf(first, from); i !== -1 && i + text.length <= bytes.length; i = bytes.indexOf(first, i + 1)) {
    for (let j = 1; j < text.length; j++) if (bytes[i + j] !== text.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

function lastIndexOf(bytes: Uint8Array, text: string, before: number): number {
  let found = -1;
  for (let i = indexOf(bytes, text); i !== -1 && i < before; i = indexOf(bytes, text, i + 1)) found = i;
  return found;
}

/**
 * The largest JPEG stored as-is (`/Filter /DCTDecode`) in a PDF, or null when
 * the PDF holds none. Reads the stream's declared `/Length`, and falls back to
 * the bytes up to `endstream` when the length is kept in another object.
 */
export function extractJpeg(pdf: Uint8Array): Uint8Array | null {
  let best: Uint8Array | null = null;
  for (let at = indexOf(pdf, "/DCTDecode"); at !== -1; at = indexOf(pdf, "/DCTDecode", at + 1)) {
    const dictStart = lastIndexOf(pdf, "<<", at);
    const streamAt = indexOf(pdf, "stream", at);
    if (dictStart === -1 || streamAt === -1) continue;
    // The keyword is followed by LF or CRLF, then the data.
    let start = streamAt + "stream".length;
    if (pdf[start] === 0x0d) start += 1;
    if (pdf[start] === 0x0a) start += 1;
    const dict = latin1.decode(pdf.subarray(dictStart, streamAt));
    const declared = /\/Length\s+(\d+)(?!\s+\d+\s+R)/u.exec(dict);
    let end = declared ? start + Number(declared[1]) : indexOf(pdf, "endstream", start);
    if (end === -1 || end > pdf.length) continue;
    // Without a declared length the line break before `endstream` is not data.
    if (!declared) while (end > start && (pdf[end - 1] === 0x0a || pdf[end - 1] === 0x0d)) end -= 1;
    const data = pdf.subarray(start, end);
    const isJpeg = data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (isJpeg && (!best || data.length > best.length)) best = data;
  }
  return best;
}

export type LabelScan =
  | { status: "ok"; jpeg: Uint8Array }
  /** No such label, or the database has no scan for it. */
  | { status: "missing" }
  /** There is a scan, but not one this app can show as an image. */
  | { status: "unsupported" };

/** The label's scan as a JPEG. Throws when the database does not answer. */
export async function getLabelScan(id: string): Promise<LabelScan> {
  if (!/^\d+$/u.test(id)) return { status: "missing" };
  let pdf: Uint8Array;
  if (fixtureMode()) {
    if (!(await getLabel(id))) return { status: "missing" };
    pdf = Buffer.from(scanFixture.pdfBase64, "base64");
  } else {
    const res = await fetch(labelImageUrls(id).full, { cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    // The file store answers 403 for a scan it does not have.
    if (res.status === 403 || res.status === 404) return { status: "missing" };
    if (!res.ok) throw new Error(`Label database answered ${res.status}.`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_PDF_BYTES) return { status: "unsupported" };
    pdf = new Uint8Array(await res.arrayBuffer());
    if (pdf.length > MAX_PDF_BYTES) return { status: "unsupported" };
  }
  const jpeg = extractJpeg(pdf);
  return jpeg ? { status: "ok", jpeg } : { status: "unsupported" };
}
