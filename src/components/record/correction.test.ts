import { describe, it, expect } from "vitest";
import { Product, Regimen } from "@/lib/schemas";
import { metforminStandard, metforminEr, centrumSilver } from "@/lib/fixtures/products";
import { computeDailyTotals } from "@/lib/totals";
import { buildRegistryIndex } from "@/lib/registry";
import { hasProductIdentityChanged, prepareProductCorrection } from "./correction";

describe("strength correction reconciliation", () => {
  it("preserves catalog identity for review without confirming stale strength", () => {
    const initial = Product.parse({ ...metforminStandard, strength_text: "500 mg", facts_confirmed: true,
      exact_drug_product_candidate: { normalization_status: "confirmed", source: "manual", rxnorm_candidate: "Metformin 500 mg tablet" },
    });
    const corrected = prepareProductCorrection(initial, { ...initial, strength_text: "1,000 mg" });
    expect(corrected.strength_text).toBe("1,000 mg");
    expect(corrected.label_name).toBe(initial.label_name);
    expect(corrected.facts_confirmed).toBe(false);
    expect(corrected.clinical_substance).toEqual(initial.clinical_substance);
    expect(corrected.exact_drug_product_candidate?.normalization_status).toBe("candidate");
    expect(initial.facts_confirmed).toBe(true);
  });

  it("keeps prior ingredient amounts unconfirmed and excluded from totals", () => {
    const initial = Product.parse({ ...centrumSilver, strength_text: "original label" });
    const corrected = prepareProductCorrection(initial, { ...initial, strength_text: "corrected label" });
    expect(corrected.facts_confirmed).toBe(false);
    expect(corrected.ingredients).toEqual(initial.ingredients);
    const totals = computeDailyTotals([corrected], [Regimen.parse({ product_id: corrected.id,
      confirmed: true, prn: false, dose_quantity: 1, dose_unit: "tablet", schedule: "daily" })], buildRegistryIndex());
    expect(totals.length).toBeGreaterThan(0);
    expect(totals.every(total => total.combined === null)).toBe(true);
    expect(prepareProductCorrection(corrected, { ...corrected, label_name: "Reviewed label", facts_confirmed: true }).facts_confirmed).toBe(true);
    expect(prepareProductCorrection(corrected, { ...corrected, brand: "Updated brand" }).facts_confirmed).toBe(false);
  });

  it("also invalidates confirmation when structured strength changes", () => {
    const initial = Product.parse({ ...metforminStandard, facts_confirmed: true });
    expect(initial.clinical_substance).not.toBeNull();
    const corrected = prepareProductCorrection(initial, { ...initial, clinical_substance: {
      ...initial.clinical_substance!, strength: { amount: { value: 1000, unit: "mg" }, basis: null },
    } });
    expect(corrected.facts_confirmed).toBe(false);
  });
});


describe("release correction reconciliation", () => {
  it("retains ER identity and exact-product evidence as unconfirmed after changing to standard", () => {
    const initial = Product.parse({
      ...metforminEr,
      exact_drug_product_candidate: {
        normalization_status: "confirmed", source: "manual",
        rxnorm_candidate: "Metformin ER/XR 500 mg tablet", release_specifics: "extended release",
      },
    });
    const corrected = prepareProductCorrection(initial, {
      ...initial,
      consumer_medication_bucket: { ...initial.consumer_medication_bucket, release_bucket: "standard" },
    });
    expect(corrected.consumer_medication_bucket.release_bucket).toBe("standard");
    expect(corrected.facts_confirmed).toBe(false);
    expect(corrected.label_name).toBe(initial.label_name);
    expect(corrected.consumer_medication_bucket.display_name).toBe(initial.consumer_medication_bucket.display_name);
    expect(corrected.clinical_substance).toEqual(initial.clinical_substance);
    expect(corrected.ingredients).toEqual(initial.ingredients);
    expect(corrected.exact_drug_product_candidate).toEqual({
      ...initial.exact_drug_product_candidate, normalization_status: "candidate",
    });
    expect(initial.facts_confirmed).toBe(true);
    expect(initial.consumer_medication_bucket.release_bucket).toBe("extended_release");
    expect(initial.exact_drug_product_candidate?.normalization_status).toBe("confirmed");
    expect(prepareProductCorrection(corrected, { ...corrected, brand: "Updated brand" }).facts_confirmed).toBe(false);
    const reviewed = prepareProductCorrection(corrected, {
      ...corrected, label_name: "Metformin 500 mg tablet", facts_confirmed: true,
      consumer_medication_bucket: { ...corrected.consumer_medication_bucket, display_name: "Metformin 500 mg tablet" },
      exact_drug_product_candidate: null,
    });
    expect(reviewed.facts_confirmed).toBe(true);
    expect(reviewed.consumer_medication_bucket.release_bucket).toBe("standard");
    expect(reviewed.exact_drug_product_candidate).toBeNull();
  });

  it("invalidates confirmation when brand identity changes", () => {
    const initial = Product.parse(metforminEr);
    expect(prepareProductCorrection(initial, { ...initial, brand: "Reviewed brand" }).facts_confirmed).toBe(false);
  });
});


describe("shared identity correction boundary", () => {
  const initial = Product.parse({ ...metforminStandard, strength_text: "500 mg",
    exact_drug_product_candidate: { normalization_status: "confirmed", source: "manual", rxnorm_candidate: "Metformin 500 mg tablet" },
  });
  const changes = {
    id: { patch: { id: "another-id" }, identity: false },
    active: { patch: { active: false }, identity: false },
    facts_confirmed: { patch: { facts_confirmed: false }, identity: false },
    source: { patch: { source: "extraction" }, identity: false },
    label_reference: { patch: { label_reference: { database: "dsld", id: "277703", entry_date: "2022-11-22" } }, identity: false },
    bottle_check: { patch: { bottle_check: { method: "barcode", checked_at: "2026-11-26T00:00:00.000Z" } }, identity: false },
    label_name: { patch: { label_name: "Other medicine" }, identity: true },
    kind: { patch: { kind: "otc_drug" }, identity: true },
    brand: { patch: { brand: "Other brand" }, identity: true },
    form: { patch: { form: "oral solution" }, identity: true },
    strength: { patch: { strength: { amount: { value: 500, unit: "mg" }, per_quantity: 1, per_unit: "tablet", confirmed: true } }, identity: true },
    strength_text: { patch: { strength_text: "1,000 mg" }, identity: true },
    serving: { patch: { serving: { quantity: 2, unit: "capsule" } }, identity: true },
    consumer_medication_bucket: { patch: { consumer_medication_bucket: {
      ...initial.consumer_medication_bucket, release_bucket: "extended_release",
    } }, identity: true },
    clinical_substance: { patch: { clinical_substance: {
      ...initial.clinical_substance!, ingredient: "Other substance",
    } }, identity: true },
    exact_drug_product_candidate: { patch: { exact_drug_product_candidate: {
      ...initial.exact_drug_product_candidate!, ndc: "corrected-product-code",
    } }, identity: true },
    ingredients: { patch: { ingredients: initial.ingredients.map(node => ({ ...node, amount: { value: 1000, unit: "mg" as const } })) }, identity: true },
  } satisfies Record<keyof Product, { patch: Partial<Product>; identity: boolean }>;

  it("covers every field in the parsed product contract", () => {
    expect(Object.keys(changes).sort()).toEqual(Object.keys(initial).sort());
  });

  it.each(Object.entries(changes))("routes %s through the shared decision", (_field, { patch, identity }) => {
    const draft = { ...initial, ...patch } as Product;
    expect(hasProductIdentityChanged(initial, draft)).toBe(identity);
    const corrected = prepareProductCorrection(initial, draft);
    expect(corrected.facts_confirmed).toBe(identity ? false : draft.facts_confirmed);
    expect(corrected.exact_drug_product_candidate?.normalization_status).toBe(identity ? "candidate" : "confirmed");
    expect(corrected.label_name).toBe(draft.label_name);
    expect(corrected.ingredients).toEqual(draft.ingredients);
  });

  it("treats future top-level and nested facts as identity by default", () => {
    const future = { ...initial, route: "oral" };
    const changed = { ...future, route: "topical" };
    expect(hasProductIdentityChanged(future, changed)).toBe(true);
    expect(prepareProductCorrection(future, changed).facts_confirmed).toBe(false);
    const nested = { ...initial, clinical_substance: { ...initial.clinical_substance!, future_fact: "new identity" } };
    expect(hasProductIdentityChanged(initial, nested)).toBe(true);
    expect(prepareProductCorrection(initial, nested).facts_confirmed).toBe(false);
  });

  it("preserves confirmation for evidence edits and reordered object keys", () => {
    const draft = { ...initial,
      ingredients: initial.ingredients.map(node => ({ ...node,
        provenance: { ...node.provenance, source_text: "Corrected transcription" }, confidence: 0.8,
        amount: { unit: node.amount.unit, value: node.amount.value },
      })),
    };
    expect(hasProductIdentityChanged(initial, draft)).toBe(false);
    expect(prepareProductCorrection(initial, draft).facts_confirmed).toBe(true);
  });
});
