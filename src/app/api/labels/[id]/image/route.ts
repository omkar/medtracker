import { NextResponse, type NextRequest } from "next/server";
import { getLabelScan } from "@/lib/labels/scan";

/**
 * A label's scan as a JPEG, for the in-app viewer. A label's id names one
 * printed version that never changes, so the picture can be kept for a long
 * time. The status tells the viewer what to offer instead: 404 no scan, 415 a
 * scan that is only a PDF, 502 the database did not answer.
 */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const scan = await getLabelScan(id);
    if (scan.status === "missing") return NextResponse.json({ error: "There is no label image for that id." }, { status: 404 });
    if (scan.status === "unsupported") return NextResponse.json({ error: "That label image is only available as a PDF." }, { status: 415 });
    return new Response(new Blob([new Uint8Array(scan.jpeg)], { type: "image/jpeg" }), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=604800, s-maxage=2592000",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "The supplement label database didn't answer. Try again." }, { status: 502 });
  }
}
