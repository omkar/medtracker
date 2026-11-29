import { NextResponse, type NextRequest } from "next/server";
import { searchLabels } from "@/lib/labels/dsld";

/**
 * Supplement label search against the NIH Dietary Supplement Label Database,
 * by name, brand, or barcode number. Proxied so lookups share one server-side
 * cache and the browser never depends on a third-party origin.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 3) return NextResponse.json({ hits: [] });
  try {
    return NextResponse.json({ hits: await searchLabels(q.slice(0, 120)) });
  } catch {
    return NextResponse.json({ hits: [], error: "The supplement label database didn't answer. Try again, or enter it by hand." }, { status: 502 });
  }
}
