import { describe, expect, it } from "vitest";
import { FixtureLabelExtractor } from "./fixtureExtractor";
import { extractionToAddedProduct } from "./toProduct";
import { Product, Regimen, BLEND_CHILD_STATUS } from "@/lib/schemas";
import { defaultRegistryIndex } from "@/lib/registry";
import { placeProduct } from "@/lib/tiers";

const extractor = new FixtureLabelExtractor();

async function extract(fixtureKey: string) {
  return extractor.extract({
    imageBase64: "",
    mediaType: "image/png",
    fixtureKey,
  });
}

describe("extractionToAddedProduct", () => {
  it("maps the Centrum extraction into a schema-valid multivitamin product", async () => {
    const extraction = await extract("centrum");
    const { product, regimen } = extractionToAddedProduct({
      extraction,
      productName: "Centrum Silver",
      id: "p_centrum",
    });

    // Round-trips through the schemas — parse never throws on this output.
    expect(() => Product.parse(product)).not.toThrow();
    expect(() => Regimen.parse(regimen)).not.toThrow();

    expect(product.source).toBe("extraction");
    expect(product.kind).toBe("supplement");
    // The whole extracted tree is carried onto the product (every ingredient).
    expect(product.ingredients).toHaveLength(extraction.ingredients.length);
    // §4.1: a 4-nutrient label with no single clinical substance is a multivitamin.
    expect(placeProduct(product, defaultRegistryIndex).reason).toBe("multivitamin");
  });

  it("never carries an inferred amount onto a proprietary-blend child", async () => {
    const extraction = await extract("centrum");
    const { product } = extractionToAddedProduct({
      extraction,
      productName: "Centrum Silver",
      id: "p_centrum",
    });

    const blend = product.ingredients.find((n) => n.is_proprietary_blend);
    expect(blend).toBeDefined();
    expect(blend!.children.length).toBeGreaterThan(0);
    for (const child of blend!.children) {
      expect(child.amount.value).toBeNull();
      expect(child.quantity_status).toBe(BLEND_CHILD_STATUS);
    }
  });

  it("infers Rx kind when an Rx active is matched", async () => {
    const extraction = await extract("metformin");
    const { product } = extractionToAddedProduct({
      extraction,
      productName: "Metformin",
      id: "p_metformin",
    });
    expect(product.kind).toBe("rx");
  });

  it("preserves a skipped regimen as unknown", async () => {
    const extraction = await extract("centrum");
    const { regimen } = extractionToAddedProduct({
      extraction,
      productName: "Centrum Silver",
      id: "p_centrum",
      regimen: { uncertain: true },
    });
    expect(regimen.dose_quantity).toBeNull();
    expect(regimen.dose_unit).toBeNull();
    expect(regimen.prn).toBeNull();
    expect(regimen.schedule).toBeNull();
    expect(regimen.notes).toMatch(/not confirmed/i);
  });
});
