import type { Product } from "@/lib/schemas";
import type { LabelHit } from "./dsld";

/**
 * Whether a product's facts were checked against the bottle the person has.
 * Free of server-only imports: the list, the editor and the sheet all read it.
 *
 * Only a product filled in from a published label can be unchecked. A product
 * typed by hand or read from the person's own photo has no database label to
 * differ from, so it is never asked for a check.
 */

type Checkable = Pick<Product, "label_reference" | "bottle_check">;

/** True when the facts came from a database label nobody compared with the bottle. */
export function needsBottleCheck(product: Checkable): boolean {
  return product.label_reference !== null && product.bottle_check === null;
}

/** "2023" from the label's entry date, or null when the database gave none. */
export function labelYear(product: Pick<Product, "label_reference">): string | null {
  const year = product.label_reference?.entry_date?.slice(0, 4) ?? "";
  return /^\d{4}$/u.test(year) ? year : null;
}

/**
 * The plain sentence fragment for an unchecked product, shared by the list and
 * the sheet: "from a 2023 database label, not checked against the bottle".
 * Null when there is nothing to say.
 */
export function bottleCheckNote(product: Checkable, bottle = "the bottle"): string | null {
  if (!needsBottleCheck(product)) return null;
  const year = labelYear(product);
  return `from a ${year ? `${year} ` : ""}database label, not checked against ${bottle}`;
}

/** How a checked product was checked, for the editor and the detail view. */
export function bottleCheckedText(product: Checkable): string | null {
  switch (product.bottle_check?.method) {
    case "barcode": return "Checked against your bottle by its barcode.";
    case "photo": return "Checked against your photo of the bottle.";
    case "by_eye": return "You compared this label with your bottle.";
    default: return null;
  }
}

/** What `/api/labels/[id]/barcode` answers about a barcode read off the bottle. */
export type BarcodeAnswer =
  | { status: "match" }
  /** Other labels carry that barcode; this one does not. */
  | { status: "different"; others: LabelHit[] }
  /** No label in the database carries it. */
  | { status: "unknown" };
