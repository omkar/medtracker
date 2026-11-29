import type { AmountUnit, AggregationCompleteness } from "../schemas/enums";
import type { Amount } from "../schemas/common";
import type { Product } from "../schemas/product";
import type { AmountBasis, IngredientNode } from "../schemas/ingredient";
import type { Regimen } from "../schemas/regimen";
import type { SubstanceRegistryEntry } from "../schemas/registry";
import type { RegistryIndex } from "../registry/index";
import { defaultRegistryIndex, lookupSubstance } from "../registry/index";
import { assignTier } from "../tiers/tiers";
import { convertAmount } from "../tiers/units";
import { SCHEDULE_LABEL } from "../dose";
import { hasDaysOff, servingsOnDayTaken, servingsPerDay, timesPerDay } from "./schedule";
import { formatAmount } from "./format";

/**
 * §5.3 Regimen-weighted daily totals across products, with binding honesty rules.
 *
 * For each `routine`/`notable` substance, sum daily intake across every product
 * that contains it, weighted by that product's regimen. The rules are honesty
 * rules first, arithmetic second:
 *
 *  - **Only `declared_exact` amounts with registry-convertible units are summed.**
 *    Blend members, `not_declared`, ranges/minimums, and PRN/uncertain schedules
 *    are never estimated — they render as an `≥ X + unquantified` floor.
 *  - **Form-dependent / incompatible units are never combined** (retinol vs
 *    beta-carotene). When a substance's quantified contributions don't all
 *    reconcile to one unit, they show as side-by-side per-unit subtotals.
 *  - A substance in ≥2 products gets a neutral multi-source marker.
 *  - A combined total ≥ the registry UL gets a neutral, factual above-UL note
 *    with the reference value — never alarmist, never diagnostic (§8).
 *  - **A schedule with days off is never flattened into one number.** A tablet
 *    taken every other day counts as its average per day, and the row also
 *    states the most taken in one day ("up to 65 mg on days taken"). The UL is
 *    checked against both, and the note says which one reached it.
 *  - `notable` substances surface even when nothing is quantifiable
 *    (St. John's Wort in a blend → "included, amount not declared on label").
 *
 * Pure function of (products, regimens, registry). The tier engine (§4.2) is
 * reused to decide which substances belong in this section.
 */

/** A per-unit subtotal, kept separate when units can't be combined (§5.3). */
export interface UnitSubtotal {
  unit: AmountUnit;
  /** Equivalent basis shared by this subtotal's amounts ("DFE"), or null. */
  basis?: AmountBasis | null;
  amount: number;
  /** Product ids contributing to this subtotal. */
  sources: string[];
}

export interface SubstanceDailyTotal {
  /** Registry normalized name of the substance. */
  substance: string;
  entry: SubstanceRegistryEntry | null;
  /**
   * Combined daily total in a single canonical (label-native) unit, present only
   * when every quantified contribution reconciles to one unit. Null in the
   * units-not-combined case.
   */
  combined: { amount: number; unit: AmountUnit } | null;
  /**
   * The most taken in one day, in the combined unit: every product's amount
   * on a day it is taken, added up. Present only when some product has days
   * off, so that it is more than the daily average in `combined`.
   */
  peak: { amount: number; unit: AmountUnit } | null;
  /**
   * Per-unit subtotals. One entry in the combined case; ≥2 in the
   * units-not-combined case.
   */
  subtotals: UnitSubtotal[];
  completeness: AggregationCompleteness;
  /** Products contributing an amount we will not estimate (blend / PRN / …). */
  unquantifiedSources: string[];
  /** Distinct products contributing anything (for the multi-source marker). */
  productCount: number;
  multiSource: boolean;
  /** True when the daily total, or the most taken in one day, is at or above the substance's UL. */
  aboveUl: boolean;
  /** The UL rendered in the combined unit (e.g. `4,000 IU`), or null. */
  aboveUlReference: { amount: number; unit: AmountUnit } | null;
  /** Neutral, factual above-UL note with citation, or null (§5.3, §8). */
  aboveUlNote: string | null;
  /** The rendered honesty string for the totals row. */
  display: string;
  /** Each product's part, in list order. */
  sources: SubstanceSource[];
}

/**
 * Label servings/day for a product: the person's confirmed usage against the
 * serving the label amounts refer to. Missing or unreviewed facts, or no
 * recorded serving basis, cannot produce a daily amount.
 */
function productServingsPerDay(product: Product, regimens: ReadonlyMap<string, Regimen>): number | null {
  if (!product.facts_confirmed) return null;
  const regimen = regimens.get(product.id);
  if (!regimen) return null;
  return servingsPerDay(regimen, product.serving);
}

/** Label servings on a day the product is taken; equal to the above unless its schedule has days off. */
function productServingsOnDayTaken(product: Product, regimens: ReadonlyMap<string, Regimen>): number | null {
  if (!product.facts_confirmed) return null;
  const regimen = regimens.get(product.id);
  if (!regimen) return null;
  return servingsOnDayTaken(regimen, product.serving);
}

/**
 * Whether a matched ingredient is added up with the same substance in other
 * products on the sheet's "Combined across products" section: any registry
 * substance listed as an active ingredient, except excipients. Unmatched names
 * never combine, because equal label text does not prove the same substance.
 * The editor uses this to say which it will be.
 */
export function combinesAcrossProducts(substance: string, labelSection: IngredientNode["label_section"] = "active", index: RegistryIndex = defaultRegistryIndex): boolean {
  const entry = lookupSubstance(index, substance);
  return entry !== null && labelSection === "active" && entry.kind !== "excipient";
}

const qualifiesForCombined: Qualifies = (entry, node) => combinesAcrossProducts(entry.normalized_name, node.label_section);

/**
 * The sheet's "Combined across products" view (docs/CLINICAL_DATA.md): every
 * registry substance that comes from two or more active products, added up per
 * day under the same honesty rules as `computeDailyTotals`, with each product's
 * part; plus any single-product substance whose daily amount reaches its NIH
 * upper intake level. No tier filter: a routine vitamin from two products is
 * exactly what a reader needs to see summed. Sorted by substance name.
 */
export function combinedAcrossProducts(
  products: readonly Product[],
  regimens: readonly Regimen[],
  index: RegistryIndex,
): SubstanceDailyTotal[] {
  const regimenMap = new Map(regimens.map((r) => [r.product_id, r] as const));
  const bySubstance = collectContributions(products, regimenMap, index, qualifiesForCombined, false);
  return [...bySubstance.values()]
    .filter((group): group is ContributionGroup & { entry: SubstanceRegistryEntry } => group.entry !== null)
    .map(({ entry, contributions }) => summarize(entry, contributions, false))
    .filter((total) => total.productCount >= 2 || total.aboveUl)
    .sort((a, b) => a.substance.localeCompare(b.substance));
}

/** A substance belongs in the totals section if it's a nutrient or tiers notable. */
function qualifiesForTotals(entry: SubstanceRegistryEntry, node: IngredientNode, product: Product): boolean {
  if (entry.kind === "nutrient") return true;
  const tier = assignTier({
    productKind: product.kind,
    labelSection: node.label_section,
    registryEntry: entry,
  }).tier;
  return tier === "notable";
}

interface Contribution {
  productId: string;
  /** The product's name, for the per-product breakdown. */
  productName: string;
  /** The ingredient as the label words it ("Vitamin D3 (as cholecalciferol)"). */
  ingredientName: string;
  /** Quantified daily amount (declared_exact × doses/day), or null. */
  amount: Amount | null;
  /** The amount on a day the product is taken; differs from `amount` only on a schedule with days off. */
  onDayTaken: Amount | null;
  /** The schedule in words ("every other day") when `amount` is an average over days off, else null. */
  averagedOver: string | null;
  /** Equivalent basis the label states the amount on ("DFE"), or null. */
  basis: AmountBasis | null;
  /** Why the amount is not counted, when it is not. */
  unquantifiedReason: string | null;
}

/** One product's part of a combined total, for the sheet's breakdown. */
export interface SubstanceSource {
  productId: string;
  productName: string;
  ingredientName: string;
  /** Daily amount from this product, or null when it cannot be counted. */
  amount: Amount | null;
  /** Equivalent basis of `amount` ("DFE"), or null. */
  amountBasis: AmountBasis | null;
  /**
   * "amount not stated", "in a blend, amount not listed", … when amount is
   * null. Beside an amount, how an average came about: "on average (65 mg
   * every other day)".
   */
  note: string | null;
}

interface ContributionGroup {
  substance: string;
  entry: SubstanceRegistryEntry | null;
  contributions: Contribution[];
}

/** Why an occurrence has no daily amount, in words for the sheet's breakdown. */
function unquantifiedReason(node: IngredientNode, product: Product, regimen: Regimen | undefined, doses: number | null): string | null {
  if (node.quantity_status === "included_in_parent_total_not_declared") return "in a blend, amount not listed";
  if (node.amount.value === null || node.amount.unit === null) return "amount not stated";
  if (node.quantity_status !== "declared_exact") return "amount on label is not exact";
  if (doses !== null) return null;
  if (!product.facts_confirmed) return "product facts need review";
  if (!regimen || !regimen.confirmed || regimen.dose_quantity === null) return "daily amount unknown until the dose is confirmed";
  if (regimen.prn || timesPerDay(regimen.schedule) === null) return "no fixed daily amount on this schedule";
  if (!product.serving || product.serving.quantity === null) return "label serving size not recorded";
  return "label serving and dose are in different units";
}

type Qualifies = (entry: SubstanceRegistryEntry, node: IngredientNode, product: Product) => boolean;

/** Group every qualifying substance occurrence across products into contributions. */
function collectContributions(
  products: readonly Product[],
  regimens: ReadonlyMap<string, Regimen>,
  index: RegistryIndex,
  qualifies: Qualifies = qualifiesForTotals,
  includeUnmatched = true,
): Map<string | symbol, ContributionGroup> {
  const bySubstance = new Map<string | symbol, ContributionGroup>();

  for (const product of products) {
    if (!product.active) continue;
    const doses = productServingsPerDay(product, regimens);
    const dosesOnDayTaken = productServingsOnDayTaken(product, regimens);
    const regimen = regimens.get(product.id);
    const averagedOver = doses !== null && regimen && hasDaysOff(regimen.schedule) ? SCHEDULE_LABEL[regimen.schedule!].toLowerCase() : null;

    const visit = (node: IngredientNode) => {
      const entry = lookupSubstance(index, node.matched_registry_substance);
      // Blend members have no amount of their own; their blend is already listed.
      if (includeUnmatched && !entry && node.label_section === "active" && !node.is_proprietary_blend &&
          node.quantity_status !== "included_in_parent_total_not_declared") {
        // Keep unmatched occurrences separate: equal label text does not establish identity.
        bySubstance.set(Symbol(), {
          substance: node.name, entry: null, contributions: [{ productId: product.id, productName: product.label_name, ingredientName: node.name, amount: null, onDayTaken: null, averagedOver: null, basis: null, unquantifiedReason: "not in the substance list" }],
        });
      }
      if (entry && qualifies(entry, node, product)) {
        let bucket = bySubstance.get(entry.normalized_name);
        if (!bucket) {
          bucket = { substance: entry.normalized_name, entry, contributions: [] };
          bySubstance.set(entry.normalized_name, bucket);
        }
        // Only declared_exact amounts on a definite daily schedule are summed;
        // everything else is an unquantified contribution (never estimated).
        const summable =
          node.quantity_status === "declared_exact" &&
          node.amount.value !== null &&
          node.amount.unit !== null &&
          doses !== null;
        bucket.contributions.push({
          productId: product.id,
          productName: product.label_name,
          ingredientName: node.name,
          amount: summable
            ? { value: node.amount.value! * doses!, unit: node.amount.unit }
            : null,
          onDayTaken: summable
            ? { value: node.amount.value! * (dosesOnDayTaken ?? doses!), unit: node.amount.unit }
            : null,
          averagedOver: summable ? averagedOver : null,
          basis: node.amount_basis ?? null,
          unquantifiedReason: summable ? null : unquantifiedReason(node, product, regimen, doses),
        });
      }
      node.children.forEach(visit);
    };

    product.ingredients.forEach(visit);
  }

  return bySubstance;
}

/** Choose the canonical (label-native) unit: the first quantified unit, else UL/DV. */
function canonicalUnit(
  entry: SubstanceRegistryEntry,
  quantified: Amount[],
): AmountUnit | null {
  const first = quantified.find((a) => a.unit !== null);
  if (first?.unit) return first.unit;
  return entry.nutrient?.ul?.unit ?? entry.nutrient?.dv?.unit ?? null;
}

function conversionsFor(entry: SubstanceRegistryEntry) {
  return entry.nutrient?.unit_conversions ?? [];
}

const ABOVE_UL_NOTE = (ref: string) =>
  `Total exceeds NIH upper intake level (${ref}) — worth mentioning to your clinician.`;
/** For a row with days off: which of its two figures reached the UL. */
const AVERAGE_ABOVE_UL_NOTE = (ref: string) =>
  `Daily average exceeds NIH upper intake level (${ref}) — worth mentioning to your clinician.`;
const DAY_TAKEN_ABOVE_UL_NOTE = (ref: string) =>
  `Amount on days taken exceeds NIH upper intake level (${ref}); the daily average does not — worth mentioning to your clinician.`;
/** Two sums of the same amounts differ only by rounding below this. */
const SAME_AMOUNT = 1e-9;

function summarize(
  entry: SubstanceRegistryEntry,
  contributions: Contribution[],
  markMultiSource = true,
): SubstanceDailyTotal {
  const productIds = new Set(contributions.map((c) => c.productId));
  const unquantifiedSources = [
    ...new Set(contributions.filter((c) => c.amount === null).map((c) => c.productId)),
  ];
  const quantified = contributions
    .filter((c): c is Contribution & { amount: Amount } => c.amount !== null)
    .map((c) => ({ productId: c.productId, amount: c.amount, onDayTaken: c.onDayTaken ?? c.amount, basis: c.basis }));
  // "400 mcg DFE" and "400 mcg" are different measures: only add amounts that
  // share a basis, and say which basis a combined figure is in.
  const bases = new Set(quantified.map((q) => q.basis));
  const sharedBasis = bases.size === 1 ? [...bases][0]! : null;

  const conversions = conversionsFor(entry);
  const canonical = canonicalUnit(entry, quantified.map((q) => q.amount));

  // Try to reconcile every quantified contribution to the canonical unit.
  let combinedAmount: number | null = 0;
  let combinedOnDayTaken = 0;
  const combinedSources: string[] = [];
  let allReconcile = canonical !== null && bases.size <= 1;
  if (canonical !== null) {
    for (const q of quantified) {
      const converted = convertAmount(q.amount, canonical, conversions);
      const convertedOnDayTaken = convertAmount(q.onDayTaken, canonical, conversions);
      if (converted === null || convertedOnDayTaken === null) {
        allReconcile = false;
        break;
      }
      combinedAmount = (combinedAmount ?? 0) + converted;
      combinedOnDayTaken += convertedOnDayTaken;
      combinedSources.push(q.productId);
    }
  }

  let combined: { amount: number; unit: AmountUnit } | null = null;
  let peak: { amount: number; unit: AmountUnit } | null = null;
  let subtotals: UnitSubtotal[];

  if (allReconcile && canonical !== null && quantified.length > 0) {
    combined = { amount: combinedAmount!, unit: canonical };
    // Every product's amount on a day it is taken: the most that can fall on one day.
    if (combinedOnDayTaken > combinedAmount! * (1 + SAME_AMOUNT)) peak = { amount: combinedOnDayTaken, unit: canonical };
    subtotals = [{ unit: canonical, basis: sharedBasis, amount: combinedAmount!, sources: combinedSources }];
  } else {
    // Units-not-combined (or no quantified): group quantified amounts per unit.
    const perUnit = new Map<string, UnitSubtotal>();
    for (const q of quantified) {
      const unit = q.amount.unit!;
      const key = `${unit} ${q.basis ?? ""}`;
      const existing = perUnit.get(key);
      if (existing) {
        existing.amount += q.amount.value!;
        existing.sources.push(q.productId);
      } else {
        perUnit.set(key, { unit, basis: q.basis, amount: q.amount.value!, sources: [q.productId] });
      }
    }
    subtotals = [...perUnit.values()];
  }

  // Completeness (§6 enum): exact only when fully quantified in one unit.
  let completeness: AggregationCompleteness;
  if (combined !== null) {
    completeness = unquantifiedSources.length > 0 ? "partial_unknown" : "exact";
  } else if (subtotals.length > 1) {
    completeness = "units_not_combined";
  } else {
    completeness = "partial_unknown";
  }

  // Above-UL check — only meaningful for a single combined total. A row with
  // days off has two figures; both are checked and the note says which one.
  let aboveUl = false;
  let aboveUlReference: { amount: number; unit: AmountUnit } | null = null;
  let aboveUlNote: string | null = null;
  const ul = entry.nutrient?.ul ?? null;
  if (combined !== null && ul) {
    const inUlUnit = (amount: number) => convertAmount({ value: amount, unit: combined.unit }, ul.unit, conversions);
    const combinedInUlUnit = inUlUnit(combined.amount);
    const peakInUlUnit = peak ? inUlUnit(peak.amount) : null;
    const ulInCombinedUnit = convertAmount(
      { value: ul.amount, unit: ul.unit },
      combined.unit,
      conversions,
    );
    const averageAbove = combinedInUlUnit !== null && combinedInUlUnit >= ul.amount;
    const dayTakenAbove = peakInUlUnit !== null && peakInUlUnit >= ul.amount;
    if (averageAbove || dayTakenAbove) {
      aboveUl = true;
      const refUnit = ulInCombinedUnit !== null ? combined.unit : ul.unit;
      const refAmount = ulInCombinedUnit !== null ? ulInCombinedUnit : ul.amount;
      aboveUlReference = { amount: refAmount, unit: refUnit };
      const ref = formatAmount(refAmount, refUnit);
      aboveUlNote = !peak ? ABOVE_UL_NOTE(ref) : averageAbove ? AVERAGE_ABOVE_UL_NOTE(ref) : DAY_TAKEN_ABOVE_UL_NOTE(ref);
    }
  }

  const productCount = productIds.size;
  const multiSource = productCount >= 2;
  const display = renderDisplay({
    combined,
    peak,
    basis: sharedBasis,
    alsoIn: alsoInLabelUnit(combined, conversions),
    peakAlsoIn: alsoInLabelUnit(peak, conversions),
    subtotals,
    unquantifiedCount: unquantifiedSources.length,
    quantifiedCount: quantified.length,
    multiSource: multiSource && markMultiSource,
    productCount,
  });

  return {
    substance: entry.normalized_name,
    entry,
    combined,
    peak,
    subtotals,
    completeness,
    unquantifiedSources,
    productCount,
    multiSource,
    aboveUl,
    aboveUlReference,
    aboveUlNote,
    display,
    sources: contributions.map((c) => ({
      productId: c.productId,
      productName: c.productName,
      ingredientName: c.ingredientName,
      amount: c.amount,
      amountBasis: c.amount ? c.basis : null,
      note: c.amount && c.onDayTaken && c.averagedOver
        ? `on average (${formatAmount(c.onDayTaken.value!, c.onDayTaken.unit!, c.basis)} ${c.averagedOver})`
        : c.unquantifiedReason,
    })),
  };
}

function pluralProducts(n: number): string {
  return n === 1 ? "1 product" : `${n} products`;
}

/**
 * A nutrient labelled in two units (vitamin D in IU and mcg) reads in both, so
 * "50 mcg" also says "(2,000 IU)" for a reader who knows the label figure.
 */
function alsoInLabelUnit(
  combined: { amount: number; unit: AmountUnit } | null,
  conversions: readonly { from_unit: AmountUnit; to_unit: AmountUnit; factor: number }[],
): string | null {
  if (!combined) return null;
  const iu = conversions.find((conv) => conv.from_unit === "IU" || conv.to_unit === "IU");
  if (!iu) return null;
  const other = combined.unit === "IU" ? (iu.from_unit === "IU" ? iu.to_unit : iu.from_unit) : ("IU" as AmountUnit);
  const value = convertAmount({ value: combined.amount, unit: combined.unit }, other, conversions);
  return value === null ? null : formatAmount(value, other);
}

function renderDisplay(args: {
  combined: { amount: number; unit: AmountUnit } | null;
  peak: { amount: number; unit: AmountUnit } | null;
  basis: AmountBasis | null;
  alsoIn: string | null;
  peakAlsoIn: string | null;
  subtotals: UnitSubtotal[];
  unquantifiedCount: number;
  quantifiedCount: number;
  multiSource: boolean;
  productCount: number;
}): string {
  const { combined, peak, basis, alsoIn, peakAlsoIn, subtotals, unquantifiedCount, quantifiedCount, multiSource, productCount } = args;
  const unquantifiedSuffix =
    unquantifiedCount > 0 ? ` + unquantified amounts in ${pluralProducts(unquantifiedCount)}` : "";
  const multiSuffix = multiSource ? ` · in ${pluralProducts(productCount)}` : "";

  let base: string;
  if (quantifiedCount === 0) {
    // Nothing quantifiable — a notable substance still surfaces (§5.3).
    base = "included, daily amount not quantifiable (check label and regimen)";
    return `${base}${multiSuffix}`;
  }

  if (combined !== null) {
    const average = formatAmount(combined.amount, combined.unit, basis) + (alsoIn ? ` (${alsoIn})` : "");
    // With days off the daily figure is an average, said beside the most in one day.
    const amount = peak
      ? `${average} on average, up to ${formatAmount(peak.amount, peak.unit, basis)}${peakAlsoIn ? ` (${peakAlsoIn})` : ""} on days taken`
      : average;
    base = unquantifiedCount > 0 ? `≥ ${amount}${unquantifiedSuffix}` : amount;
  } else {
    // Side-by-side per-unit subtotals (units-not-combined).
    const parts = subtotals.map((s) => formatAmount(s.amount, s.unit, s.basis)).join(" + ");
    const floor = unquantifiedCount > 0 ? `≥ ${parts}${unquantifiedSuffix}` : parts;
    base = floor;
  }
  return `${base}${multiSuffix}`;
}

/**
 * Compute regimen-weighted daily totals for every substance that belongs in the
 * totals section (§5.3). Results are sorted by substance name for deterministic
 * ordering (same inputs → same output).
 */
export function computeDailyTotals(
  products: readonly Product[],
  regimens: readonly Regimen[],
  index: RegistryIndex,
): SubstanceDailyTotal[] {
  const regimenMap = new Map(regimens.map((r) => [r.product_id, r] as const));
  const bySubstance = collectContributions(products, regimenMap, index);
  return [...bySubstance.values()]
    .map(({ substance, entry, contributions }) => entry ? summarize(entry, contributions) : ({
      substance, entry: null, combined: null, peak: null, subtotals: [],
      completeness: "partial_unknown" as const, unquantifiedSources: contributions.map(c => c.productId),
      productCount: 1, multiSource: false, aboveUl: false, aboveUlReference: null, aboveUlNote: null,
      display: "Unverified ingredient - daily total not calculated",
      sources: contributions.map((c) => ({ productId: c.productId, productName: c.productName, ingredientName: c.ingredientName, amount: null, amountBasis: null, note: c.unquantifiedReason })),
    }))
    .sort((a, b) => a.substance.localeCompare(b.substance));
}
