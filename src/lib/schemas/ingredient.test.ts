import { describe, expect, it } from "vitest";
import { BLEND_CHILD_STATUS, IngredientNode } from "./ingredient";
import type { IngredientNode as IngredientNodeType } from "./ingredient";

/**
 * The proprietary-blend invariants (§6 validation rules 1–2) are the single most
 * important guarantee in the schema layer: never infer a blend child's amount.
 */

function leaf(overrides: Partial<IngredientNodeType> = {}): IngredientNodeType {
  return {
    name: "Vitamin C",
    matched_registry_substance: "vitamin c",
    amount: { value: 60, unit: "mg" },
    quantity_status: "declared_exact",
    label_section: "active",
    provenance: { method: "seed_fixture", source_text: "Vitamin C 60 mg", has_source_evidence: true },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
    ...overrides,
  };
}

function blendChild(overrides: Partial<IngredientNodeType> = {}): IngredientNodeType {
  return leaf({
    name: "St. John's Wort extract",
    matched_registry_substance: "st johns wort",
    amount: { value: null, unit: null },
    quantity_status: BLEND_CHILD_STATUS,
    label_section: "active",
    provenance: { method: "seed_fixture", source_text: "St. John's Wort", has_source_evidence: false },
    ...overrides,
  });
}

function blendParent(children: IngredientNodeType[]): IngredientNodeType {
  return leaf({
    name: "Sleep Proprietary Blend",
    matched_registry_substance: null,
    amount: { value: 500, unit: "mg" },
    quantity_status: "proprietary_blend_total",
    is_proprietary_blend: true,
    children,
  });
}

describe("ingredient blend invariants (§6 rules 1–2)", () => {
  it("accepts a well-formed blend whose children have null amounts", () => {
    const parsed = IngredientNode.parse(blendParent([blendChild(), blendChild({ name: "Valerian" })]));
    expect(parsed.children).toHaveLength(2);
    for (const child of parsed.children) {
      expect(child.amount.value).toBeNull();
      expect(child.quantity_status).toBe(BLEND_CHILD_STATUS);
    }
  });

  it("REJECTS a blend child with an inferred (non-null) amount and no source evidence (rule 1)", () => {
    const bad = blendParent([
      blendChild({
        amount: { value: 250, unit: "mg" },
        provenance: { method: "claude_extraction", source_text: null, has_source_evidence: false },
      }),
    ]);
    const result = IngredientNode.safeParse(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => /cannot be inferred/i.test(i.message))).toBe(true);
    }
  });

  it("REJECTS a blend child that is not `included_in_parent_total_not_declared` (rule 2)", () => {
    const bad = blendParent([blendChild({ quantity_status: "declared_exact", amount: { value: null, unit: null } })]);
    const result = IngredientNode.safeParse(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => new RegExp(BLEND_CHILD_STATUS).test(i.message))).toBe(true);
    }
  });

  it("REJECTS a blend child with a non-null amount even when source evidence is claimed (rule 2 null-amount)", () => {
    const bad = blendParent([
      blendChild({
        amount: { value: 100, unit: "mg" },
        provenance: { method: "label_ocr", source_text: "100 mg", has_source_evidence: true },
      }),
    ]);
    const result = IngredientNode.safeParse(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => /must have a null amount/i.test(i.message))).toBe(true);
    }
  });

  it("enforces that `included_in_parent_total_not_declared` implies a null amount anywhere it appears", () => {
    const bad = leaf({ quantity_status: BLEND_CHILD_STATUS, amount: { value: 5, unit: "mg" } });
    expect(IngredientNode.safeParse(bad).success).toBe(false);
  });

  it("rejects a non-blend leaf that carries children", () => {
    const bad = leaf({ children: [leaf()] });
    expect(IngredientNode.safeParse(bad).success).toBe(false);
  });

  it("rejects a proprietary blend with no children", () => {
    const bad = blendParent([]);
    expect(IngredientNode.safeParse(bad).success).toBe(false);
  });

  it("accepts an ordinary declared leaf", () => {
    expect(IngredientNode.safeParse(leaf()).success).toBe(true);
  });
});
