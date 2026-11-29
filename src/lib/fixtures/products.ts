import type { IngredientNode } from "../schemas/ingredient";
import { BLEND_CHILD_STATUS } from "../schemas/ingredient";
import type { Product } from "../schemas/product";
import type { AmountUnit, QuantityStatus } from "../schemas/enums";

/**
 * Synthetic product fixtures (docs/PLAN.md §7.4). All data is invented for
 * schema/tier/totals testing — there is **NO PHI** (§8): no patient names, DOBs,
 * addresses, phone numbers, Rx numbers, or insurance/pharmacy IDs. The only
 * proper nouns are substance and product names.
 *
 * Coverage: metformin standard / ER / unknown-release, Centrum Silver (full
 * micronutrient label), a proprietary-blend product, tirzepatide (Rx), fish oil.
 */

// ---------------------------------------------------------------------------
// Small builders keep the fixtures readable without hiding the invariants.
// ---------------------------------------------------------------------------

/** A declared, source-evidenced leaf ingredient. */
function declared(
  name: string,
  matched: string | null,
  value: number,
  unit: AmountUnit,
  opts: { section?: "active" | "other"; status?: QuantityStatus } = {},
): IngredientNode {
  return {
    name,
    matched_registry_substance: matched,
    amount: { value, unit },
    quantity_status: opts.status ?? "declared_exact",
    label_section: opts.section ?? "active",
    provenance: {
      method: "seed_fixture",
      source_text: `${name} ${value} ${unit}`,
      has_source_evidence: true,
    },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}

/** An "other ingredients" leaf with no declared amount (excipient / minor). */
function otherIngredient(name: string, matched: string | null): IngredientNode {
  return {
    name,
    matched_registry_substance: matched,
    amount: { value: null, unit: null },
    quantity_status: "not_declared",
    label_section: "other",
    provenance: {
      method: "seed_fixture",
      source_text: name,
      has_source_evidence: true,
    },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}

/** A blend child: amount is always null and folded into the parent total. */
function blendChild(name: string, matched: string | null): IngredientNode {
  return {
    name,
    matched_registry_substance: matched,
    amount: { value: null, unit: null },
    quantity_status: BLEND_CHILD_STATUS,
    label_section: "active",
    provenance: {
      // Blend children carry no source evidence for an amount — that is the
      // whole point of the invariant (§6 rule 1).
      method: "seed_fixture",
      source_text: name,
      has_source_evidence: false,
    },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}

/** A proprietary-blend parent with a declared total and folded children. */
function blend(
  name: string,
  totalValue: number,
  totalUnit: AmountUnit,
  children: IngredientNode[],
): IngredientNode {
  return {
    name,
    matched_registry_substance: null,
    amount: { value: totalValue, unit: totalUnit },
    quantity_status: "proprietary_blend_total",
    label_section: "active",
    provenance: {
      method: "seed_fixture",
      source_text: `${name} ${totalValue} ${totalUnit}`,
      has_source_evidence: true,
    },
    confidence: 1,
    is_proprietary_blend: true,
    children,
  };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Metformin 500 mg immediate-release tablet (Rx). Release is explicit. */
export const metforminStandard: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-metformin-standard",
  label_name: "Metformin 500 mg tablet",
  kind: "rx",
  form: "tablet",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Metformin 500 mg tablet",
    release_bucket: "standard",
    user_needs_to_choose_release_profile: false,
    hint: null,
    confidence: 1,
  },
  clinical_substance: {
    ingredient: "metformin hydrochloride",
    precise_ingredient: "metformin hydrochloride",
    strength: { amount: { value: 500, unit: "mg" }, basis: "salt" },
  },
  exact_drug_product_candidate: null,
  ingredients: [declared("Metformin hydrochloride", "metformin", 500, "mg")],
};

/** Metformin ER/XR 500 mg tablet (Rx). Extended release called out. */
export const metforminEr: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-metformin-er",
  label_name: "Metformin ER/XR 500 mg tablet",
  kind: "rx",
  form: "tablet",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Metformin ER/XR 500 mg tablet",
    release_bucket: "extended_release",
    user_needs_to_choose_release_profile: false,
    hint: "Extended-release — taken less often than the standard tablet.",
    confidence: 1,
  },
  clinical_substance: {
    ingredient: "metformin hydrochloride",
    precise_ingredient: "metformin hydrochloride extended release",
    strength: { amount: { value: 500, unit: "mg" }, basis: "salt" },
  },
  exact_drug_product_candidate: null,
  ingredients: [declared("Metformin hydrochloride", "metformin", 500, "mg")],
};

/** Metformin 500 mg, release NOT specified — must surface the choice (§5.1). */
export const metforminUnknownRelease: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-metformin-unknown",
  label_name: "Metformin 500 mg",
  kind: "rx",
  form: "tablet",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Metformin 500 mg (release not confirmed)",
    release_bucket: "unknown",
    user_needs_to_choose_release_profile: true,
    hint: "Is this the extended-release version? It matters for how often it's taken.",
    confidence: 0.6,
  },
  clinical_substance: {
    ingredient: "metformin hydrochloride",
    precise_ingredient: null,
    strength: { amount: { value: 500, unit: "mg" }, basis: "salt" },
  },
  exact_drug_product_candidate: null,
  ingredients: [declared("Metformin hydrochloride", "metformin", 500, "mg")],
};

/** Tirzepatide 5 mg / 0.5 mL single-dose pen (Rx injectable). */
export const tirzepatide: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-tirzepatide",
  label_name: "Tirzepatide 5 mg/0.5 mL pen injector",
  kind: "rx",
  form: "pen injector",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Tirzepatide 5 mg/0.5 mL pen",
    release_bucket: "standard",
    user_needs_to_choose_release_profile: false,
    hint: null,
    confidence: 1,
  },
  clinical_substance: {
    ingredient: "tirzepatide",
    precise_ingredient: "tirzepatide",
    strength: { amount: { value: 5, unit: "mg" }, basis: "base" },
  },
  exact_drug_product_candidate: null,
  ingredients: [declared("Tirzepatide", "tirzepatide", 5, "mg")],
};

/** Fish oil softgel — declared EPA/DHA, plain excipients. Not a blend. */
export const fishOil: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-fish-oil",
  label_name: "Fish Oil 1000 mg softgel",
  kind: "supplement",
  form: "softgel",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Fish Oil 1000 mg softgel",
    release_bucket: "standard",
    user_needs_to_choose_release_profile: false,
    hint: null,
    confidence: 1,
  },
  clinical_substance: null,
  exact_drug_product_candidate: null,
  ingredients: [
    declared("Fish oil concentrate", "fish oil", 1000, "mg"),
    declared("EPA (eicosapentaenoic acid)", "epa", 360, "mg"),
    declared("DHA (docosahexaenoic acid)", "dha", 240, "mg"),
    otherIngredient("Gelatin", "gelatin"),
    otherIngredient("Glycerin", "glycerin"),
    otherIngredient("Purified water", null),
  ],
};

/**
 * A proprietary-blend supplement ("Restful Sleep Blend"). The blend declares a
 * single total; its members — including a known interactor (St. John's Wort) —
 * are folded in with no individual amounts (§5.3, §6 rules 1–2). Melatonin
 * outside the blend is separately declared.
 */
export const proprietaryBlendSupplement: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-sleep-blend",
  label_name: "Restful Sleep Support",
  kind: "supplement",
  form: "capsule",
  brand: null,
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Restful Sleep Support capsule",
    release_bucket: "standard",
    user_needs_to_choose_release_profile: false,
    hint: null,
    confidence: 1,
  },
  clinical_substance: null,
  exact_drug_product_candidate: null,
  ingredients: [
    declared("Melatonin", "melatonin", 3, "mg"),
    blend("Restful Sleep Proprietary Blend", 500, "mg", [
      blendChild("Valerian root extract", "valerian"),
      blendChild("Chamomile flower extract", "chamomile"),
      blendChild("St. John's Wort extract", "st johns wort"),
      blendChild("L-theanine", "l-theanine"),
    ]),
    otherIngredient("Vegetable cellulose (capsule)", "cellulose"),
    otherIngredient("Rice flour", "rice flour"),
  ],
};

/**
 * Centrum Silver-class multivitamin — a full micronutrient label. Amounts are
 * representative synthetic values across a Centrum Silver 50+ nutrient set, plus
 * "other ingredients" that land in fine print (§4.2 tier `minor`). No single
 * clinical_substance (it's a multi).
 */
export const centrumSilver: Product = {
  strength: null, serving: null, label_reference: null, bottle_check: null,
  active: true, facts_confirmed: true, strength_text: null,
  id: "fx-centrum-silver",
  label_name: "Centrum Silver Adults 50+",
  kind: "supplement",
  form: "tablet",
  brand: "Centrum",
  source: "manual",
  consumer_medication_bucket: {
    display_name: "Centrum Silver Adults 50+ multivitamin",
    release_bucket: "standard",
    user_needs_to_choose_release_profile: false,
    hint: null,
    confidence: 1,
  },
  clinical_substance: null,
  exact_drug_product_candidate: null,
  ingredients: [
    declared("Vitamin A", "vitamin a", 1050, "mcg", {}),
    declared("Vitamin C", "vitamin c", 60, "mg"),
    declared("Vitamin D3", "vitamin d", 1000, "IU"),
    declared("Vitamin E", "vitamin e", 30, "IU"),
    declared("Vitamin K", "vitamin k", 30, "mcg"),
    declared("Thiamin (B1)", "thiamin", 1.5, "mg"),
    declared("Riboflavin (B2)", "riboflavin", 1.7, "mg"),
    declared("Niacin (B3)", "niacin", 20, "mg"),
    declared("Vitamin B6", "vitamin b6", 3, "mg"),
    declared("Folate", "folate", 400, "mcg"),
    declared("Vitamin B12", "vitamin b12", 1000, "mcg"),
    declared("Biotin", "biotin", 30, "mcg"),
    declared("Pantothenic acid (B5)", "pantothenic acid", 10, "mg"),
    declared("Calcium", "calcium", 220, "mg"),
    declared("Iron", "iron", 4, "mg"),
    declared("Phosphorus", "phosphorus", 20, "mg"),
    declared("Iodine", "iodine", 150, "mcg"),
    declared("Magnesium", "magnesium", 50, "mg"),
    declared("Zinc", "zinc", 11, "mg"),
    declared("Selenium", "selenium", 55, "mcg"),
    declared("Copper", "copper", 0.9, "mg"),
    declared("Manganese", "manganese", 2.3, "mg"),
    declared("Chromium", "chromium", 35, "mcg"),
    declared("Molybdenum", "molybdenum", 45, "mcg"),
    declared("Potassium", "potassium", 80, "mg"),
    declared("Lutein", "lutein", 300, "mcg"),
    otherIngredient("Microcrystalline cellulose", "cellulose"),
    otherIngredient("Guar gum", "guar gum"),
    otherIngredient("Titanium dioxide (color)", "titanium dioxide"),
    otherIngredient("Corn starch", null),
  ],
};

/** All product fixtures, in a stable order. */
export const productFixtures: Product[] = [
  metforminStandard,
  metforminEr,
  metforminUnknownRelease,
  tirzepatide,
  fishOil,
  proprietaryBlendSupplement,
  centrumSilver,
];
