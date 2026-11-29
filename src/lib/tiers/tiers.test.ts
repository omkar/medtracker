import { describe, it, expect } from "vitest";
import { Product } from "../schemas/product";
import type { SubstanceRegistryEntry } from "../schemas/registry";
import { centrumSilver } from "../fixtures/products";
import { buildRegistryIndex, lookupSubstance } from "../registry/index";
import { placeProduct } from "./placement";
import { assignTier, tierProduct, type SubstanceContext } from "./tiers";
import { convertAmount } from "./units";

const index = buildRegistryIndex();
const entry = (name: string): SubstanceRegistryEntry => {
  const e = lookupSubstance(index, name);
  if (!e) throw new Error(`test setup: "${name}" missing from registry`);
  return e;
};

describe("§4.2 substance tiers — ordered rules, first match wins", () => {
  it("rule 1: declared active of an Rx product → rx", () => {
    const t = assignTier({
      productKind: "rx",
      labelSection: "active",
      registryEntry: entry("metformin"),
    });
    expect(t).toMatchObject({ tier: "rx", rule: 1 });
  });

  it("rule 1: holds even for an unmatched active on an Rx label", () => {
    const t = assignTier({ productKind: "rx", labelSection: "active", registryEntry: null });
    expect(t).toMatchObject({ tier: "rx", rule: 1 });
  });

  it("rule 2: a curated OTC drug active → notable", () => {
    const t = assignTier({
      productKind: "otc_drug",
      labelSection: "active",
      registryEntry: entry("famotidine"),
    });
    expect(t).toMatchObject({ tier: "notable", rule: 2 });
  });

  it("rule 3: a known interactor / NTI substance → notable", () => {
    expect(
      assignTier({
        productKind: "supplement",
        labelSection: "active",
        registryEntry: entry("grapefruit extract"),
      }),
    ).toMatchObject({ tier: "notable", rule: 3 });
    // NTI flag, evaluated outside its usual Rx context, still promotes via rule 3.
    expect(
      assignTier({
        productKind: "supplement",
        labelSection: "active",
        registryEntry: entry("digoxin"),
      }),
    ).toMatchObject({ tier: "notable", rule: 3 });
  });

  it("rule 4: nutrient ≥ UL → notable+above_ul; below UL → routine", () => {
    const vitD = entry("vitamin d");
    const above = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: vitD,
      dailyTotal: { value: 4500, unit: "IU" },
    });
    expect(above).toMatchObject({ tier: "notable", rule: 4 });
    expect(above.flags.above_ul).toBe(true);

    const below = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: vitD,
      dailyTotal: { value: 3000, unit: "IU" },
    });
    expect(below).toMatchObject({ tier: "routine", rule: 4 });
    expect(below.flags.above_ul).toBe(false);
  });

  it("rule 5: botanical → notable by default, minor only when registry marks it", () => {
    expect(
      assignTier({
        productKind: "supplement",
        labelSection: "active",
        registryEntry: entry("chamomile"),
      }),
    ).toMatchObject({ tier: "notable", rule: 5 });

    const minorBotanical: SubstanceRegistryEntry = {
      normalized_name: "benign culinary herb",
      aliases: [],
      kind: "botanical",
      default_tier: "minor",
      flags: { known_interactor: false, narrow_therapeutic_index: false },
      nutrient: null,
    };
    expect(
      assignTier({ productKind: "supplement", labelSection: "active", registryEntry: minorBotanical }),
    ).toMatchObject({ tier: "minor", rule: 5 });
  });

  it("rule 6: matched excipient, or a matched substance in the other section → minor", () => {
    expect(
      assignTier({
        productKind: "supplement",
        labelSection: "active",
        registryEntry: entry("guar gum"),
      }),
    ).toMatchObject({ tier: "minor", rule: 6 });
    // A matched non-excipient listed under "other ingredients" → minor via rule 6.
    expect(
      assignTier({
        productKind: "supplement",
        labelSection: "other",
        registryEntry: entry("fish oil"),
      }),
    ).toMatchObject({ tier: "minor", rule: 6 });
  });

  it("rule 7: unmatched active → notable+unverified; unmatched other → minor", () => {
    const activeUnknown = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: null,
    });
    expect(activeUnknown).toMatchObject({ tier: "notable", rule: 7 });
    expect(activeUnknown.flags.unverified).toBe(true);

    expect(
      assignTier({ productKind: "supplement", labelSection: "other", registryEntry: null }),
    ).toMatchObject({ tier: "minor", rule: 7 });
  });

  it("fallback: a matched substance no rule captures uses its registry default tier", () => {
    // `fish oil` (kind `other`) in an active section: rules 1–7 pass → default.
    const t = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: entry("fish oil"),
    });
    expect(t).toMatchObject({ tier: "routine", rule: 0 });
  });
});

describe("§4.2 worked example — the D3 2000 IU case", () => {
  const d3softgel: Product = Product.parse({
    id: "fx-d3-2000",
    label_name: "Vitamin D3 2000 IU softgel",
    kind: "supplement",
    form: "softgel",
    source: "manual",
    consumer_medication_bucket: {
      display_name: "Vitamin D3 2000 IU softgel",
      release_bucket: "standard",
      confidence: 1,
    },
    ingredients: [
      {
        name: "Vitamin D3",
        matched_registry_substance: "vitamin d",
        amount: { value: 2000, unit: "IU" },
        quantity_status: "declared_exact",
        label_section: "active",
        provenance: {
          method: "seed_fixture",
          source_text: "Vitamin D3 2000 IU",
          has_source_evidence: true,
        },
        confidence: 1,
        is_proprietary_blend: false,
        children: [],
      },
    ],
  });

  it("the standalone D3 softgel is a visible Section 2 standalone row", () => {
    expect(placeProduct(d3softgel, index)).toMatchObject({
      section: 2,
      reason: "standalone_supplement",
    });
  });

  it("vitamin D stays routine at 3,000 IU total (below the 4,000 IU UL)", () => {
    const t = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: entry("vitamin d"),
      dailyTotal: { value: 3000, unit: "IU" },
    });
    expect(t.tier).toBe("routine");
  });

  it("vitamin D elevates to notable when a third source crosses the UL", () => {
    const t = assignTier({
      productKind: "supplement",
      labelSection: "active",
      registryEntry: entry("vitamin d"),
      dailyTotal: { value: 5000, unit: "IU" },
    });
    expect(t.tier).toBe("notable");
    expect(t.flags.above_ul).toBe(true);
  });

  it("B12 1000 mcg never elevates (no established UL)", () => {
    for (const value of [1000, 5000, 999_999]) {
      const t = assignTier({
        productKind: "supplement",
        labelSection: "active",
        registryEntry: entry("vitamin b12"),
        dailyTotal: { value, unit: "mcg" },
      });
      expect(t.tier, `B12 at ${value} mcg`).toBe("routine");
      expect(t.flags.above_ul).toBe(false);
    }
  });
});

describe("Centrum Silver fixture — expected section + tier map", () => {
  it("places Centrum Silver in Section 2 as a multivitamin", () => {
    expect(placeProduct(centrumSilver, index)).toMatchObject({ section: 2, reason: "multivitamin" });
  });

  it("tiers every micronutrient routine and every fine-print ingredient minor", () => {
    const tiers = tierProduct(centrumSilver, index);
    // No Centrum ingredient is notable at its single-product declared amounts.
    expect(tiers.some((t) => t.assignment.tier === "notable")).toBe(false);

    for (const t of tiers) {
      if (t.entry?.kind === "nutrient") {
        expect(t.assignment.tier, `${t.node.name} should be routine`).toBe("routine");
      }
      if (t.node.label_section === "other") {
        expect(t.assignment.tier, `${t.node.name} should be minor`).toBe("minor");
      }
    }

    const routineNutrients = tiers.filter(
      (t) => t.entry?.kind === "nutrient" && t.assignment.tier === "routine",
    );
    expect(routineNutrients.length).toBeGreaterThanOrEqual(20);
  });
});

describe("determinism (§4.2 acceptance)", () => {
  const contexts: SubstanceContext[] = [
    { productKind: "rx", labelSection: "active", registryEntry: entry("metformin") },
    { productKind: "otc_drug", labelSection: "active", registryEntry: entry("aspirin") },
    {
      productKind: "supplement",
      labelSection: "active",
      registryEntry: entry("vitamin d"),
      dailyTotal: { value: 5000, unit: "IU" },
    },
    { productKind: "supplement", labelSection: "other", registryEntry: null },
  ];

  it("same inputs → same tier, every time", () => {
    for (const ctx of contexts) {
      expect(assignTier(ctx)).toEqual(assignTier(ctx));
    }
  });

  it("tierProduct is a pure function over its inputs", () => {
    expect(tierProduct(centrumSilver, index)).toEqual(tierProduct(centrumSilver, index));
  });
});

describe("unit reconciliation (§5.3, rule 4 support)", () => {
  it("converts vitamin D IU → mcg via the registry factor", () => {
    const conv = entry("vitamin d").nutrient!.unit_conversions;
    expect(convertAmount({ value: 4000, unit: "IU" }, "mcg", conv)).toBeCloseTo(100);
  });

  it("converts within the metric mass family generically", () => {
    expect(convertAmount({ value: 1, unit: "mg" }, "mcg")).toBe(1000);
    expect(convertAmount({ value: 2500, unit: "mcg" }, "mg")).toBe(2.5);
    expect(convertAmount({ value: 2, unit: "g" }, "mg")).toBe(2000);
  });

  it("returns null when units cannot be reconciled (uncertainty stays visible)", () => {
    expect(convertAmount({ value: 5, unit: "mL" }, "mg")).toBeNull();
    expect(convertAmount({ value: 50, unit: "percent_dv" }, "mg")).toBeNull();
    expect(convertAmount({ value: null, unit: "mg" }, "mcg")).toBeNull();
  });
});
