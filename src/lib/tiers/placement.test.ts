import { describe, it, expect } from "vitest";
import { Product } from "../schemas/product";
import {
  metforminStandard,
  tirzepatide,
  fishOil,
  proprietaryBlendSupplement,
  centrumSilver,
  productFixtures,
} from "../fixtures/products";
import { buildRegistryIndex } from "../registry/index";
import { placeProduct, orderProducts, SECTION2_RANK } from "./placement";

const index = buildRegistryIndex();

/** A minimal OTC-drug product (aspirin 81 mg) — no OTC fixture ships in 1.1. */
const aspirin81: Product = Product.parse({
  id: "fx-aspirin-81",
  label_name: "Aspirin 81 mg tablet",
  kind: "otc_drug",
  form: "tablet",
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Aspirin 81 mg (low-dose) tablet",
    release_bucket: "delayed_release",
    confidence: 1,
  },
  clinical_substance: {
    ingredient: "aspirin",
    strength: { amount: { value: 81, unit: "mg" }, basis: "base" },
  },
  ingredients: [
    {
      name: "Aspirin",
      matched_registry_substance: "aspirin",
      amount: { value: 81, unit: "mg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Aspirin 81 mg", has_source_evidence: true },
      confidence: 1,
      is_proprietary_blend: false,
      children: [],
    },
  ],
});

describe("§4.1 product placement", () => {
  it("rule 1: an Rx-labeled product goes to Section 1", () => {
    expect(placeProduct(metforminStandard, index)).toMatchObject({ section: 1, reason: "rx" });
    expect(placeProduct(tirzepatide, index)).toMatchObject({ section: 1, reason: "rx" });
  });

  it("rule 2: everything else goes to Section 2", () => {
    for (const p of [aspirin81, fishOil, proprietaryBlendSupplement, centrumSilver]) {
      expect(placeProduct(p, index).section).toBe(2);
    }
  });

  it("orders Section 2 as OTC actives → standalone supplements → multis", () => {
    expect(placeProduct(aspirin81, index)).toMatchObject({
      rank: SECTION2_RANK.otc_active,
      reason: "otc_active",
    });
    expect(placeProduct(fishOil, index)).toMatchObject({
      rank: SECTION2_RANK.standalone_supplement,
      reason: "standalone_supplement",
    });
    expect(placeProduct(proprietaryBlendSupplement, index)).toMatchObject({
      rank: SECTION2_RANK.standalone_supplement,
    });
    expect(placeProduct(centrumSilver, index)).toMatchObject({
      rank: SECTION2_RANK.multivitamin,
      reason: "multivitamin",
    });
  });

  it("recognizes Centrum Silver as a multivitamin (many nutrient actives, no single substance)", () => {
    expect(placeProduct(centrumSilver, index).reason).toBe("multivitamin");
    // Fish oil has declared actives but no micronutrient set → standalone, not a multi.
    expect(placeProduct(fishOil, index).reason).toBe("standalone_supplement");
  });

  it("no product is ever demoted: every product gets exactly one section, none dropped", () => {
    const all = [...productFixtures, aspirin81];
    const ordered = orderProducts(all, index);
    expect(ordered).toHaveLength(all.length);
    for (const { placement } of ordered) {
      expect([1, 2]).toContain(placement.section);
    }
    // The multi (Centrum) is present and sorts after every standalone supplement.
    const centrumIdx = ordered.findIndex((o) => o.product.id === centrumSilver.id);
    const standaloneIdxs = ordered
      .filter((o) => o.placement.reason === "standalone_supplement")
      .map((o) => ordered.indexOf(o));
    expect(centrumIdx).toBeGreaterThan(Math.max(...standaloneIdxs));
  });

  it("orders deterministically: Section 1 before Section 2, ranks ascending", () => {
    const ordered = orderProducts([...productFixtures, aspirin81], index);
    const keys = ordered.map((o) => o.placement.section * 10 + o.placement.rank);
    const sorted = [...keys].sort((a, b) => a - b);
    expect(keys).toEqual(sorted);
    // Running twice yields identical order (pure function).
    const again = orderProducts([...productFixtures, aspirin81], index);
    expect(again.map((o) => o.product.id)).toEqual(ordered.map((o) => o.product.id));
  });
});
