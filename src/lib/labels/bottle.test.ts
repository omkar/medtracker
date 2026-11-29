import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/schemas";
import { bottleCheckNote, bottleCheckedText, labelYear, needsBottleCheck } from "./bottle";

type Checkable = Pick<Product, "label_reference" | "bottle_check">;

const reference = { database: "dsld" as const, id: "277703", entry_date: "2022-11-22" };
const picked: Checkable = { label_reference: reference, bottle_check: null };
const checked = (method: NonNullable<Product["bottle_check"]>["method"]): Checkable =>
  ({ label_reference: reference, bottle_check: { method, checked_at: "2026-11-26T00:00:00.000Z" } });

describe("bottle check", () => {
  it("asks only of a product filled in from a database label", () => {
    expect(needsBottleCheck(picked)).toBe(true);
    // Typed by hand, or read from the person's own photo: there is no database label to differ from.
    expect(needsBottleCheck({ label_reference: null, bottle_check: null })).toBe(false);
  });

  it("is settled by a barcode, a photo, or the person's own comparison", () => {
    for (const method of ["barcode", "photo", "by_eye"] as const) {
      expect(needsBottleCheck(checked(method))).toBe(false);
      expect(bottleCheckNote(checked(method))).toBeNull();
    }
    expect(bottleCheckedText(checked("barcode"))).toBe("Checked against your bottle by its barcode.");
    expect(bottleCheckedText(checked("photo"))).toBe("Checked against your photo of the bottle.");
    expect(bottleCheckedText(checked("by_eye"))).toBe("You compared this label with your bottle.");
    expect(bottleCheckedText(picked)).toBeNull();
  });

  it("says where an unchecked product's facts came from, with the label's year when known", () => {
    expect(bottleCheckNote(picked)).toBe("from a 2022 database label, not checked against the bottle");
    expect(bottleCheckNote(picked, "your bottle")).toBe("from a 2022 database label, not checked against your bottle");
    const undated: Checkable = { label_reference: { ...reference, entry_date: null }, bottle_check: null };
    expect(labelYear(undated)).toBeNull();
    expect(bottleCheckNote(undated)).toBe("from a database label, not checked against the bottle");
  });
});
