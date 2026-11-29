import { describe, expect, it } from "vitest";
import { Product } from "./product";
import { metforminUnknownRelease, metforminStandard } from "../fixtures/products";

describe("Product (§6 three-layer identity)", () => {
  it("accepts a fully-specified product fixture", () => {
    expect(Product.safeParse(metforminStandard).success).toBe(true);
  });

  it("requires the release choice when the release bucket is unknown (rule 6)", () => {
    expect(Product.safeParse(metforminUnknownRelease).success).toBe(true);

    const silentlyAssumed = {
      ...metforminUnknownRelease,
      consumer_medication_bucket: {
        ...metforminUnknownRelease.consumer_medication_bucket,
        user_needs_to_choose_release_profile: false,
      },
    };
    const result = Product.safeParse(silentlyAssumed);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => /release profile/i.test(i.message))).toBe(true);
    }
  });

  it("reads a product saved before label references existed as having none", () => {
    const older: Record<string, unknown> = { ...metforminStandard };
    delete older.label_reference;
    expect(Product.parse(older).label_reference).toBeNull();
    expect(Product.safeParse({ ...older, label_reference: { database: "dsld", id: "not-a-number" } }).success).toBe(false);
  });

  it("reads a product saved before bottle checks existed as not checked", () => {
    const older: Record<string, unknown> = { ...metforminStandard };
    delete older.bottle_check;
    expect(Product.parse(older).bottle_check).toBeNull();
    const checked = Product.parse({ ...older, bottle_check: { method: "photo", checked_at: "2026-11-26T00:00:00.000Z" } });
    expect(checked.bottle_check).toEqual({ method: "photo", checked_at: "2026-11-26T00:00:00.000Z" });
    expect(Product.parse({ ...older, bottle_check: { method: "by_eye" } }).bottle_check).toEqual({ method: "by_eye", checked_at: null });
    expect(Product.safeParse({ ...older, bottle_check: { method: "guessed" } }).success).toBe(false);
  });

  it("allows a null clinical_substance for a multi-ingredient product", () => {
    const parsed = Product.parse({
      ...metforminStandard,
      id: "fx-multi",
      clinical_substance: null,
    });
    expect(parsed.clinical_substance).toBeNull();
  });
});
