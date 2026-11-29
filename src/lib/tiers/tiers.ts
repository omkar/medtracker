import type { SignificanceTier, LabelSection, ProductKind } from "../schemas/enums";
import type { Amount } from "../schemas/common";
import type { SubstanceRegistryEntry } from "../schemas/registry";
import type { Product } from "../schemas/product";
import type { IngredientNode } from "../schemas/ingredient";
import type { RegistryIndex } from "../registry/index";
import { lookupSubstance } from "../registry/index";
import { convertAmount } from "./units";

/**
 * §4.2 Substance tiers — how a substance is *treated* in the aggregate views.
 *
 * This is the second, separate significance mechanism (placement is §4.1). It
 * is presentation weight, **not a risk score** (§4). A pure function over
 * (product kind, label section, registry entry, regimen-weighted daily total),
 * evaluated as an ordered rule list where the **first match wins**. Uncertainty
 * is always elevated or preserved, never silently buried (§4.2 rule 7).
 */

/** The context a single substance occurrence is judged in (§4.2 inputs). */
export interface SubstanceContext {
  /** Kind of the product this occurrence belongs to (§4.1). */
  productKind: ProductKind;
  /** Which label section the ingredient was listed under (§4.2 rules 6–7). */
  labelSection: LabelSection;
  /** The matched registry entry, or `null` when unmatched/unknown (rule 7). */
  registryEntry: SubstanceRegistryEntry | null;
  /**
   * The substance's regimen-weighted daily total across *all* products (§5.3),
   * used only by rule 4's UL comparison. `null` when unknown or not applicable
   * (e.g. non-nutrients, or a nutrient with no computed total yet).
   */
  dailyTotal?: Amount | null;
}

export interface TierAssignment {
  tier: SignificanceTier;
  flags: {
    /** Rule 4: computed daily total is at or above the nutrient's UL. */
    above_ul: boolean;
    /** Rule 7: unmatched active-section substance — treatment is unverified. */
    unverified: boolean;
  };
  /**
   * Which ordered rule decided the tier: 1–7 for a fired rule, or 0 for the
   * registry default fallback (a matched substance no rule captured).
   */
  rule: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

function assignment(
  tier: SignificanceTier,
  rule: TierAssignment["rule"],
  flags: Partial<TierAssignment["flags"]> = {},
): TierAssignment {
  return {
    tier,
    rule,
    flags: { above_ul: false, unverified: false, ...flags },
  };
}

/**
 * Is a nutrient's computed daily total at or above its UL (§4.2 rule 4)?
 * Returns false when there is no UL (e.g. B12 — can never elevate on dose
 * alone), no total, or the units cannot be reconciled (uncertainty is not a
 * promotion — the totals engine surfaces incompleteness separately, §5.3).
 */
function atOrAboveUl(entry: SubstanceRegistryEntry, dailyTotal: Amount | null | undefined): boolean {
  const ul = entry.nutrient?.ul;
  if (!ul || !dailyTotal) return false;
  const totalInUlUnit = convertAmount(dailyTotal, ul.unit, entry.nutrient?.unit_conversions ?? []);
  if (totalInUlUnit === null) return false;
  return totalInUlUnit >= ul.amount;
}

/**
 * Assign a substance occurrence its tier (§4.2). Ordered rules, first match
 * wins; a matched substance that no rule captures falls back to its registry
 * `default_tier` (rule 0).
 */
export function assignTier(ctx: SubstanceContext): TierAssignment {
  const { productKind, labelSection, registryEntry } = ctx;

  // Rule 1 — declared active of an Rx-labeled product → `rx`. Holds even when
  // the active is unmatched: on an Rx label, the active section *is* the drug.
  if (productKind === "rx" && labelSection === "active") {
    return assignment("rx", 1);
  }

  // Rule 2 — curated OTC drug active → `notable`.
  if (registryEntry?.kind === "otc_drug_active") {
    return assignment("notable", 2);
  }

  // Rule 3 — registry flags a known interactor or narrow-therapeutic-index
  // substance → `notable`.
  if (
    registryEntry &&
    (registryEntry.flags.known_interactor || registryEntry.flags.narrow_therapeutic_index)
  ) {
    return assignment("notable", 3);
  }

  // Rule 4 — nutrient: `notable` (with the neutral above-UL flag) when the
  // computed daily total ≥ UL, otherwise `routine`. A nutrient always resolves
  // here — no %DV threshold, and a UL-less nutrient stays routine (§4.2).
  if (registryEntry?.kind === "nutrient") {
    if (atOrAboveUl(registryEntry, ctx.dailyTotal)) {
      return assignment("notable", 4, { above_ul: true });
    }
    return assignment("routine", 4);
  }

  // Rule 5 — botanical / non-nutrient supplement active → `notable` by default
  // (the unregulated wildcard clinicians most want to see), unless the registry
  // marks it `minor`.
  if (registryEntry?.kind === "botanical") {
    return assignment(registryEntry.default_tier === "minor" ? "minor" : "notable", 5);
  }

  // Rule 6 — matched excipient, or any matched substance listed under the
  // label's "other ingredients" section → `minor` (fine print only).
  if (registryEntry && (registryEntry.kind === "excipient" || labelSection === "other")) {
    return assignment("minor", 6);
  }

  // Rule 7 — unmatched/unknown substance: from an active section → `notable`
  // with an `unverified` marker; from an other section → `minor`. Uncertainty
  // is elevated or preserved, never silently buried.
  if (registryEntry === null) {
    return labelSection === "active"
      ? assignment("notable", 7, { unverified: true })
      : assignment("minor", 7);
  }

  // Fallback — a matched substance no rule captured (e.g. kind `other`, or an
  // `rx_active` appearing in a non-Rx product's active section): use its
  // curated default tier.
  return assignment(registryEntry.default_tier, 0);
}

/** A resolved tier for one node in a product's ingredient tree. */
export interface IngredientTier {
  node: IngredientNode;
  entry: SubstanceRegistryEntry | null;
  assignment: TierAssignment;
  /** Depth in the ingredient tree (0 = top-level; children of a blend are 1). */
  depth: number;
}

/**
 * Map every ingredient node of a product to its tier (§4.2), resolving each
 * node's registry match and, for nutrients, its daily total.
 *
 * `dailyTotals` maps a substance's registry normalized name to its
 * regimen-weighted daily total across all products (§5.3). When omitted, a
 * nutrient is judged with no total (→ `routine`, since without a total it cannot
 * cross a UL); the totals engine (§2.2) supplies real cross-product totals.
 */
export function tierProduct(
  product: Product,
  index: RegistryIndex,
  dailyTotals: ReadonlyMap<string, Amount> = new Map(),
): IngredientTier[] {
  const results: IngredientTier[] = [];

  const visit = (node: IngredientNode, depth: number) => {
    const entry = lookupSubstance(index, node.matched_registry_substance);
    const dailyTotal = entry ? (dailyTotals.get(entry.normalized_name) ?? node.amount) : node.amount;
    const tier = assignTier({
      productKind: product.kind,
      labelSection: node.label_section,
      registryEntry: entry,
      dailyTotal,
    });
    results.push({ node, entry, assignment: tier, depth });
    node.children.forEach((child) => visit(child, depth + 1));
  };

  product.ingredients.forEach((node) => visit(node, 0));
  return results;
}
