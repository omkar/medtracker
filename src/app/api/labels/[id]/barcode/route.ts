import { NextResponse, type NextRequest } from "next/server";
import { formatUpc, getLabel, sameUpc, searchLabels } from "@/lib/labels/dsld";
import type { BarcodeAnswer } from "@/lib/labels/bottle";

/**
 * Is the barcode on the person's bottle the one the database holds for this
 * label? Answers `match`; `different` with the labels that do carry that
 * barcode; or `unknown` when no label does. A label picked by name is one
 * printing of a product, so this is the quickest way to tell whether it is the
 * printing in the person's hand.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const code = request.nextUrl.searchParams.get("code") ?? "";
  if (formatUpc(code) === null) {
    return NextResponse.json({ error: "That isn't a 12 or 13 digit barcode number. Check the digits under the bars." }, { status: 400 });
  }
  try {
    const label = await getLabel(id);
    if (!label) return NextResponse.json({ error: "That label isn't in the database." }, { status: 404 });
    if (sameUpc(label.upcSku, code)) return NextResponse.json({ status: "match" } satisfies BarcodeAnswer);
    const others = (await searchLabels(code)).filter((hit) => hit.id !== id);
    return NextResponse.json((others.length > 0 ? { status: "different", others } : { status: "unknown" }) satisfies BarcodeAnswer);
  } catch {
    return NextResponse.json({ error: "The supplement label database didn't answer. Try again in a moment." }, { status: 502 });
  }
}
