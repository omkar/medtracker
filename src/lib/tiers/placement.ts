import type { Product } from "../schemas/product";
import type { IngredientNode } from "../schemas/ingredient";
import type { RegistryIndex } from "../registry/index";
import { lookupSubstance } from "../registry/index";
import { isInjectable } from "../forms";
import { productDisplayName } from "../dose";

/**
 * §4.1 Product placement — which sheet section a product's row appears in.
 *
 * This is the first of the two separate significance mechanisms. It is a pure
 * function of the product (and the registry, to recognize multivitamins) and is
 * **trivially deterministic**. Its defining rule: **no product is ever
 * demoted** — every product the person takes gets exactly one row in Section 1
 * or Section 2 (§5.4). The `minor` substance tier (§4.2) applies only to
 * ingredients, never to a product's placement.
 */

/** Which top-level sheet section a product's row belongs to (§5.4). */
export type SheetSection = 1 | 2;

/**
 * Ordering rank *within* Section 2 (§4.1): OTC drug actives first, then
 * standalone supplements/botanicals, then multivitamins/multis last. Section 1
 * products all share rank 0 (no sub-ordering is specified for prescriptions).
 */
export const SECTION2_RANK = {
  otc_active: 0,
  standalone_supplement: 1,
  multivitamin: 2,
} as const;
export type Section2Rank = (typeof SECTION2_RANK)[keyof typeof SECTION2_RANK];

export interface Placement {
  /** Section 1 (prescriptions) or Section 2 (OTC & supplements). */
  section: SheetSection;
  /** Sort rank within the section; lower sorts earlier. */
  rank: number;
  /** The placement rationale, for display/debugging and tests. */
  reason: "rx" | "otc_active" | "standalone_supplement" | "multivitamin";
}

/**
 * A product is treated as a multivitamin/multi when it carries several distinct
 * micronutrient actives and no single clinical substance (Centrum Silver, §4.1).
 * Threshold is a named constant so it is tunable as the registry grows.
 */
export const MULTIVITAMIN_NUTRIENT_THRESHOLD = 3;

/** Count distinct registry-nutrient actives declared on a product's label. */
function distinctNutrientActives(product: Product, index: RegistryIndex): number {
  const seen = new Set<string>();
  const visit = (node: IngredientNode) => {
    if (node.label_section === "active") {
      const entry = lookupSubstance(index, node.matched_registry_substance);
      if (entry?.kind === "nutrient") {
        seen.add(entry.normalized_name);
      }
    }
    node.children.forEach(visit);
  };
  product.ingredients.forEach(visit);
  return seen.size;
}

function isMultivitamin(product: Product, index: RegistryIndex): boolean {
  return (
    product.clinical_substance === null &&
    distinctNutrientActives(product, index) >= MULTIVITAMIN_NUTRIENT_THRESHOLD
  );
}

/**
 * Place a single product (§4.1). Pure and deterministic:
 *  1. Rx-labeled product → Section 1.
 *  2. Otherwise Section 2, ranked: OTC drug actives → standalone
 *     supplements/botanicals → multivitamins/multis last.
 */
export function placeProduct(product: Product, index: RegistryIndex): Placement {
  // Injected prescriptions (pens, syringes, vials) lead the list: they are
  // the ones a clinician most needs to see at a glance.
  if (product.kind === "rx") {
    return { section: 1, rank: isInjectable(product.form) ? 0 : 1, reason: "rx" };
  }

  if (product.kind === "otc_drug") {
    return { section: 2, rank: SECTION2_RANK.otc_active, reason: "otc_active" };
  }

  // Supplements: multivitamins sort last, everything else is a standalone.
  if (isMultivitamin(product, index)) {
    return { section: 2, rank: SECTION2_RANK.multivitamin, reason: "multivitamin" };
  }
  return {
    section: 2,
    rank: SECTION2_RANK.standalone_supplement,
    reason: "standalone_supplement",
  };
}

/**
 * Order a set of products for the sheet (§4.1, §5.4). Stable: products sort by
 * (section, within-section rank, then label name, then id) so the same input
 * always yields the same order. Every product is retained — none is dropped or
 * demoted off the sheet.
 */
export function orderProducts<T extends Product>(
  products: readonly T[],
  index: RegistryIndex,
): Array<{ product: T; placement: Placement }> {
  return products
    .map((product) => ({ product, placement: placeProduct(product, index) }))
    .sort((a, b) => {
      if (a.placement.section !== b.placement.section) {
        return a.placement.section - b.placement.section;
      }
      if (a.placement.rank !== b.placement.rank) {
        return a.placement.rank - b.placement.rank;
      }
      const byName = productDisplayName(a.product).localeCompare(productDisplayName(b.product));
      if (byName !== 0) return byName;
      return a.product.id.localeCompare(b.product.id);
    });
}
