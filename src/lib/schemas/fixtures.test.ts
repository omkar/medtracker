import { describe, expect, it } from "vitest";
import { Product } from "./product";
import { BLEND_CHILD_STATUS } from "./ingredient";
import type { IngredientNode } from "./ingredient";
import {
  centrumSilver,
  fishOil,
  metforminEr,
  metforminStandard,
  metforminUnknownRelease,
  productFixtures,
  proprietaryBlendSupplement,
  tirzepatide,
} from "../fixtures/products";
import { regimenFixtures } from "../fixtures/regimens";
import { registryFixtures } from "../fixtures/registry";

/** Walk an ingredient tree, yielding every node. */
function* walk(nodes: IngredientNode[]): Generator<IngredientNode> {
  for (const node of nodes) {
    yield node;
    yield* walk(node.children);
  }
}

describe("product fixtures (§7.4)", () => {
  it("every fixture validates against the Product schema", () => {
    for (const product of productFixtures) {
      const result = Product.safeParse(product);
      expect(result.success, `${product.id} should validate`).toBe(true);
    }
  });

  it("covers the required §7.4 set: metformin ×3, Centrum, blend, tirzepatide, fish oil", () => {
    expect(metforminStandard.consumer_medication_bucket.release_bucket).toBe("standard");
    expect(metforminEr.consumer_medication_bucket.release_bucket).toBe("extended_release");
    expect(metforminUnknownRelease.consumer_medication_bucket.release_bucket).toBe("unknown");
    expect(tirzepatide.kind).toBe("rx");
    expect(fishOil.kind).toBe("supplement");
    // Centrum Silver is a full micronutrient label — many declared micronutrients.
    const declaredMicros = centrumSilver.ingredients.filter(
      (i) => i.label_section === "active" && i.amount.value !== null,
    );
    expect(declaredMicros.length).toBeGreaterThanOrEqual(20);
    expect(centrumSilver.clinical_substance).toBeNull();
  });

  it("the proprietary blend never gives its children inferred amounts (§6 rules 1–2)", () => {
    const blends = [...walk(proprietaryBlendSupplement.ingredients)].filter((n) => n.is_proprietary_blend);
    expect(blends.length).toBeGreaterThanOrEqual(1);
    for (const blend of blends) {
      expect(blend.children.length).toBeGreaterThan(0);
      for (const child of blend.children) {
        expect(child.amount.value).toBeNull();
        expect(child.quantity_status).toBe(BLEND_CHILD_STATUS);
      }
    }
    // St. John's Wort — a known interactor — lives inside the blend, not fine print.
    const sjw = [...walk(proprietaryBlendSupplement.ingredients)].find(
      (n) => n.matched_registry_substance === "st johns wort",
    );
    expect(sjw?.quantity_status).toBe(BLEND_CHILD_STATUS);
  });

  it("guar gum sits in the 'other ingredients' section (fine-print candidate, §4.2)", () => {
    const guar = [...walk(centrumSilver.ingredients)].find((n) => n.matched_registry_substance === "guar gum");
    expect(guar?.label_section).toBe("other");
  });

  it("contains NO PHI in any fixture (§8)", () => {
    const blob = JSON.stringify({ productFixtures, regimenFixtures, registryFixtures });
    // No prescriber names, no phone numbers, no emails, no SSN/MRN/DOB markers.
    expect(regimenFixtures.every((r) => r.prescriber === null)).toBe(true);
    const phiPatterns: RegExp[] = [
      /\b\d{3}-\d{2}-\d{4}\b/, // SSN
      /\b\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/, // US phone
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, // email
      /\bMRN\b/i,
      /\bDOB\b/i,
      /\bdate of birth\b/i,
      /\bRx\s*#/i,
      /\binsurance\b/i,
    ];
    for (const pattern of phiPatterns) {
      expect(pattern.test(blob), `fixture blob must not match ${pattern}`).toBe(false);
    }
  });
});
