import { describe, expect, it } from "vitest";
import { BLEND_CHILD_STATUS, LabelExtraction } from "@/lib/schemas";
import { CONFIDENCE_THRESHOLD, validateExtraction } from "./validation";
import type { RawExtraction, RawIngredientNode } from "./types";

/**
 * §6 deterministic validation rules 1–5 (+ unit mapping). Each test feeds a raw
 * extraction that violates one rule and asserts the sanitized output plus the
 * raised flag. All run with NO ANTHROPIC_API_KEY (pure functions, no network).
 */

function leaf(overrides: Partial<RawIngredientNode> = {}): RawIngredientNode {
  return {
    name: "Vitamin C",
    matched_registry_substance: null,
    amount: { value: 100, unit: "mg" },
    quantity_status: "declared_exact",
    label_section: "active",
    provenance: { method: "claude_extraction", source_text: "Vitamin C 100 mg", has_source_evidence: true },
    confidence: 0.95,
    is_proprietary_blend: false,
    children: [],
    ...overrides,
  };
}

function raw(ingredients: RawIngredientNode[], overall = 0.9): RawExtraction {
  return {
    id: "extraction-test",
    extracted_at: "2026-01-01T00:00:00.000Z",
    ingredients,
    overall_confidence: overall,
    provenance: { image_hash: "sha256:test", model: "test", prompt_version: "test" },
  };
}

describe("validateExtraction — always schema-valid", () => {
  it("returns a LabelExtraction that re-parses cleanly", () => {
    const result = validateExtraction(raw([leaf()]));
    expect(() => LabelExtraction.parse(result)).not.toThrow();
    expect(result.validation_flags).toEqual([]);
  });
});

describe("rule 1 — blend child inferred amount rejected", () => {
  const blend = leaf({
    name: "Focus Blend",
    amount: { value: 500, unit: "mg" },
    quantity_status: "proprietary_blend_total",
    is_proprietary_blend: true,
    children: [
      leaf({
        name: "Caffeine",
        amount: { value: 100, unit: "mg" }, // inferred child amount
        quantity_status: "declared_exact",
        provenance: { method: "claude_extraction", source_text: "Caffeine", has_source_evidence: false },
      }),
    ],
  });
  const result = validateExtraction(raw([blend]));

  it("raises blend_inferred_amount_rejected", () => {
    expect(result.validation_flags).toContain("blend_inferred_amount_rejected");
  });

  it("nulls the child amount and folds it to the blend status", () => {
    const child = result.ingredients[0]!.children[0]!;
    expect(child.amount.value).toBeNull();
    expect(child.amount.unit).toBeNull();
    expect(child.quantity_status).toBe(BLEND_CHILD_STATUS);
  });
});

describe("rule 2 — blend children are null-amount, even with source evidence", () => {
  const blend = leaf({
    name: "Sleep Blend",
    quantity_status: "proprietary_blend_total",
    is_proprietary_blend: true,
    children: [
      leaf({
        name: "Melatonin",
        amount: { value: 3, unit: "mg" }, // has evidence, but blend children still fold
        provenance: { method: "claude_extraction", source_text: "Melatonin 3 mg", has_source_evidence: true },
      }),
    ],
  });
  const result = validateExtraction(raw([blend]));

  it("folds the child to null amount + blend status", () => {
    const child = result.ingredients[0]!.children[0]!;
    expect(child.amount.value).toBeNull();
    expect(child.quantity_status).toBe(BLEND_CHILD_STATUS);
  });

  it("does not raise the rule-1 inferred flag when evidence exists", () => {
    expect(result.validation_flags).not.toContain("blend_inferred_amount_rejected");
  });
});

describe("rule 3 — clinical-interpretation language", () => {
  it("flags curative / diagnostic phrasing", () => {
    const result = validateExtraction(
      raw([leaf({ name: "Lisinopril — lowers your blood pressure" })]),
    );
    expect(result.validation_flags).toContain("clinical_language_detected");
  });

  it("does not flag a plain ingredient name", () => {
    const result = validateExtraction(raw([leaf({ name: "Lisinopril" })]));
    expect(result.validation_flags).not.toContain("clinical_language_detected");
  });
});

describe("rule 4 — PHI is scrubbed and flagged", () => {
  const result = validateExtraction(
    raw([
      leaf({
        provenance: {
          method: "claude_extraction",
          source_text: "Patient: John Doe DOB 01/02/1980 Rx #123456 555-867-5309",
          has_source_evidence: true,
        },
      }),
    ]),
  );

  it("raises phi_detected", () => {
    expect(result.validation_flags).toContain("phi_detected");
  });

  it("removes the identifiers from the stored text", () => {
    const text = result.ingredients[0]!.provenance.source_text ?? "";
    expect(text).not.toContain("John Doe");
    expect(text).not.toContain("123456");
    expect(text).not.toContain("555-867-5309");
    expect(text).not.toContain("01/02/1980");
  });
});

describe("rule 5 — low confidence", () => {
  it("flags a below-threshold overall confidence", () => {
    const result = validateExtraction(raw([leaf()], CONFIDENCE_THRESHOLD - 0.1));
    expect(result.validation_flags).toContain("low_confidence");
  });

  it("flags a below-threshold node confidence", () => {
    const result = validateExtraction(raw([leaf({ confidence: 0.2 })]));
    expect(result.validation_flags).toContain("low_confidence");
  });
});

describe("unit mapping — unrecognized unit", () => {
  const result = validateExtraction(raw([leaf({ amount: { value: 2, unit: "puffs" } })]));

  it("raises unit_unmapped and drops the unit", () => {
    expect(result.validation_flags).toContain("unit_unmapped");
    expect(result.ingredients[0]!.amount.unit).toBeNull();
    expect(result.ingredients[0]!.quantity_status).toBe("unit_unmapped");
  });
});
