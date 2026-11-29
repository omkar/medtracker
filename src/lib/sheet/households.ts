/**
 * Synthetic multi-product households for Doctor Sheet tests (§5.4, §7.4). All
 * data is invented — there is **NO PHI** (§8): the only proper nouns are
 * substance/product names. These exercise the sheet's scaling promise: a small
 * 6-product household that fits one page, and an 18-product household whose
 * fine print must flow to page 2/back.
 *
 * The three information-rich fixtures (fish oil, a proprietary blend, Centrum
 * Silver) are reused from `src/lib/fixtures` so the aggregate view (section 3)
 * has real matched-substance totals; the remaining rows are simple, honest
 * single-active products built here to reach the household sizes.
 */
import { Product } from "../schemas/product";
import type { AmountUnit, ProductKind } from "../schemas/enums";
import { Regimen } from "../schemas/regimen";
import {
  centrumSilver,
  fishOil,
  metforminEr,
  metforminStandard,
  proprietaryBlendSupplement,
  tirzepatide,
} from "../fixtures/products";

interface SimpleSpec {
  id: string;
  label: string;
  kind: ProductKind;
  form: string;
  ingredient: string;
  value: number;
  unit: AmountUnit;
}

/** A valid single-active product with one declared, source-evidenced ingredient. */
function simpleProduct(spec: SimpleSpec): Product {
  return Product.parse({
    id: spec.id,
    label_name: spec.label,
    kind: spec.kind,
    form: spec.form,
    brand: null,
    source: "manual",
    consumer_medication_bucket: {
      display_name: spec.label,
      release_bucket: "standard",
      user_needs_to_choose_release_profile: false,
      hint: null,
      confidence: 1,
    },
    clinical_substance: null,
    exact_drug_product_candidate: null,
    ingredients: [
      {
        name: spec.ingredient,
        matched_registry_substance: null,
        amount: { value: spec.value, unit: spec.unit },
        quantity_status: "declared_exact",
        label_section: "active",
        provenance: {
          method: "manual",
          source_text: `${spec.ingredient} ${spec.value} ${spec.unit}`,
          has_source_evidence: true,
        },
        confidence: 1,
        is_proprietary_blend: false,
        children: [],
      },
    ],
  });
}

/** Clone a fixture product under a fresh id + display name (keeps it valid). */
function cloneProduct(base: Product, id: string, label: string): Product {
  return Product.parse({
    ...base,
    id,
    label_name: label,
    consumer_medication_bucket: {
      ...base.consumer_medication_bucket,
      display_name: label,
    },
  });
}

function dailyRegimen(productId: string, quantity: number, unit: string): Regimen {
  return Regimen.parse({ confirmed: true,
    product_id: productId,
    dose_quantity: quantity,
    dose_unit: unit,
    schedule: "daily",
    timing: "morning",
    prn: false,
    notes: null,
    start_date: null,
    prescriber: null,
  });
}

// --- 6-product household (fits one page) ------------------------------------

const OTC_IBUPROFEN = simpleProduct({
  id: "hh-otc-ibuprofen",
  label: "Ibuprofen 200 mg tablet",
  kind: "otc_drug",
  form: "tablet",
  ingredient: "Ibuprofen",
  value: 200,
  unit: "mg",
});

export const household6: { products: Product[]; regimens: Regimen[] } = {
  products: [
    metforminStandard, // Rx
    tirzepatide, // Rx
    OTC_IBUPROFEN, // OTC active
    fishOil, // standalone supplement
    proprietaryBlendSupplement, // standalone supplement (blend)
    centrumSilver, // multivitamin
  ],
  regimens: [
    dailyRegimen(metforminStandard.id, 1, "tablet"),
    dailyRegimen(tirzepatide.id, 1, "pen injector"),
    dailyRegimen(OTC_IBUPROFEN.id, 1, "tablet"),
    dailyRegimen(fishOil.id, 2, "softgel"),
    dailyRegimen(proprietaryBlendSupplement.id, 1, "capsule"),
    dailyRegimen(centrumSilver.id, 1, "tablet"),
  ],
};

// --- 18-product household (fine print flows to page 2) ----------------------

const RX_EXTRA: Product[] = [
  simpleProduct({ id: "hh-rx-lisinopril", label: "Lisinopril 10 mg tablet", kind: "rx", form: "tablet", ingredient: "Lisinopril", value: 10, unit: "mg" }),
  simpleProduct({ id: "hh-rx-atorvastatin", label: "Atorvastatin 20 mg tablet", kind: "rx", form: "tablet", ingredient: "Atorvastatin", value: 20, unit: "mg" }),
  simpleProduct({ id: "hh-rx-levothyroxine", label: "Levothyroxine 50 mcg tablet", kind: "rx", form: "tablet", ingredient: "Levothyroxine", value: 50, unit: "mcg" }),
];

const OTC_EXTRA: Product[] = [
  simpleProduct({ id: "hh-otc-acetaminophen", label: "Acetaminophen 500 mg tablet", kind: "otc_drug", form: "tablet", ingredient: "Acetaminophen", value: 500, unit: "mg" }),
  simpleProduct({ id: "hh-otc-aspirin", label: "Aspirin 81 mg tablet", kind: "otc_drug", form: "tablet", ingredient: "Aspirin", value: 81, unit: "mg" }),
];

const SUPP_EXTRA: Product[] = [
  simpleProduct({ id: "hh-supp-vitd", label: "Vitamin D3 2000 IU softgel", kind: "supplement", form: "softgel", ingredient: "Vitamin D", value: 2000, unit: "IU" }),
  simpleProduct({ id: "hh-supp-mag", label: "Magnesium 400 mg capsule", kind: "supplement", form: "capsule", ingredient: "Magnesium", value: 400, unit: "mg" }),
  simpleProduct({ id: "hh-supp-vitc", label: "Vitamin C 500 mg tablet", kind: "supplement", form: "tablet", ingredient: "Vitamin C", value: 500, unit: "mg" }),
  simpleProduct({ id: "hh-supp-turmeric", label: "Turmeric 500 mg capsule", kind: "supplement", form: "capsule", ingredient: "Turmeric", value: 500, unit: "mg" }),
  simpleProduct({ id: "hh-supp-b12", label: "Vitamin B12 1000 mcg tablet", kind: "supplement", form: "tablet", ingredient: "Vitamin B12", value: 1000, unit: "mcg" }),
];

const MULTI_EXTRA = cloneProduct(centrumSilver, "hh-supp-daily-multi", "Daily Multivitamin Complete");

const household18Products: Product[] = [
  // Rx (section 1)
  metforminStandard,
  metforminEr,
  tirzepatide,
  ...RX_EXTRA,
  // OTC actives (section 2)
  OTC_IBUPROFEN,
  ...OTC_EXTRA,
  // standalone supplements (section 2)
  fishOil,
  proprietaryBlendSupplement,
  ...SUPP_EXTRA,
  // multivitamins (section 2, sort last)
  centrumSilver,
  MULTI_EXTRA,
];

export const household18: { products: Product[]; regimens: Regimen[] } = {
  products: household18Products,
  regimens: household18Products.map((p) =>
    dailyRegimen(p.id, 1, p.form === "softgel" ? "softgel" : "tablet"),
  ),
};
