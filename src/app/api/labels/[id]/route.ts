import { NextResponse, type NextRequest } from "next/server";
import { getLabel } from "@/lib/labels/dsld";
import { labelToDraft } from "@/lib/labels/toProduct";

/**
 * One DSLD label, mapped to an unsaved record for the person to check against
 * their bottle. The draft carries the % Daily Value cross-check notes, and is
 * marked as checked against the bottle only when `?barcode=` is the label's
 * own barcode.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // The barcode the person scanned to find this label, if that is how they got here.
  const barcode = request.nextUrl.searchParams.get("barcode");
  try {
    const label = await getLabel(id);
    if (!label) return NextResponse.json({ error: "That label isn't in the database." }, { status: 404 });
    return NextResponse.json({ draft: labelToDraft(label, undefined, barcode) });
  } catch {
    return NextResponse.json({ error: "The supplement label database didn't answer. Try again, or enter it by hand." }, { status: 502 });
  }
}
