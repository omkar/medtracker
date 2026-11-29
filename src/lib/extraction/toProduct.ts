import {
  Product,
  Regimen,
  type IngredientNode,
  type LabelExtraction,
  type ProductKind,
  type ScheduleKind,
} from "@/lib/schemas";
import {
  defaultRegistryIndex,
  lookupSubstance,
  type RegistryIndex,
} from "@/lib/registry";

/**
 * Turn a reviewed `LabelExtraction` into a schema-valid `{ product, regimen }`
 * (docs/PLAN.md §5.2 → §5.4). This is the bridge from the extraction review UI
 * (mt-dl8) to the persisted list and Doctor Sheet: the extracted ingredient
 * tree becomes the product's `ingredients`, so a scanned label reaches Section 3
 * totals and the fine print exactly like a manually-added product would.
 *
 * SAFETY (§8, §6): the ingredient tree is passed through `Product.parse`
 * verbatim, so the proprietary-blend invariants (rules 1–2) are re-enforced at
 * the persistence boundary. A blend child amount can never be inferred here —
 * the mapper only carries amounts the extraction already declared with source
 * evidence. It invents no amounts of its own.
 */

export interface ExtractionRegimenDraft {
  dose_quantity?: number | null;
  dose_unit?: string | null;
  schedule?: ScheduleKind | null;
  /** True when the regimen was not confirmed — kept first-class (§5.5). */
  uncertain?: boolean;
}

export interface ExtractionProductInput {
  extraction: LabelExtraction;
  /** The product name the user confirmed on the review screen. */
  productName: string;
  /** Stable product id (caller-supplied so the mapping stays pure/testable). */
  id: string;
  /** Dosage form only when explicitly supplied. */
  form?: string;
  regimen?: ExtractionRegimenDraft;
}

/**
 * Infer product kind from the matched registry actives (§4.1). An Rx active
 * makes it Rx; an OTC drug active makes it OTC; otherwise it is a supplement —
 * the common case for a scanned vitamin/supplement label. Purely a placement
 * hint; the user can always re-file it manually later.
 */
function inferKind(
  ingredients: readonly IngredientNode[],
  index: RegistryIndex,
): ProductKind {
  let sawOtcDrug = false;
  const visit = (node: IngredientNode): ProductKind | null => {
    const entry = lookupSubstance(index, node.matched_registry_substance);
    if (entry?.kind === "rx_active") return "rx";
    if (entry?.kind === "otc_drug_active") sawOtcDrug = true;
    for (const child of node.children) {
      const childKind = visit(child);
      if (childKind === "rx") return "rx";
    }
    return null;
  };
  for (const node of ingredients) {
    if (visit(node) === "rx") return "rx";
  }
  return sawOtcDrug ? "otc_drug" : "supplement";
}

export function extractionToAddedProduct(
  input: ExtractionProductInput,
  index: RegistryIndex = defaultRegistryIndex,
): { product: Product; regimen: Regimen } {
  const ingredients = input.extraction.ingredients;
  const kind = inferKind(ingredients, index);
  const form = input.form?.trim() || null;
  const draft = input.regimen ?? {};

  const product = Product.parse({
    id: input.id,
    label_name: input.productName.trim(),
    kind,
    form,
    facts_confirmed: true,
    brand: null,
    source: "extraction",
    consumer_medication_bucket: {
      display_name: input.productName.trim(),
      // Extraction does not declare a release profile.
      release_bucket: "unknown",
      user_needs_to_choose_release_profile: true,
      hint: null,
      confidence: input.extraction.overall_confidence,
    },
    // Multi-ingredient products (multivitamins, blends) have no single clinical
    // substance (§6); leave it null rather than inventing one.
    clinical_substance: null,
    exact_drug_product_candidate: null,
    ingredients,
  });

  const schedule = draft.schedule ?? null;
  const regimen = Regimen.parse({
    product_id: input.id,
    dose_quantity: draft.dose_quantity ?? null,
    dose_unit: draft.dose_unit?.trim() || null,
    schedule,
    timing: null,
    prn: schedule === null ? null : schedule === "as_needed",
    confirmed: true,
    notes: draft.uncertain ? "Regimen not confirmed by the user." : null,
    start_date: null,
    prescriber: null,
  });

  return { product, regimen };
}
