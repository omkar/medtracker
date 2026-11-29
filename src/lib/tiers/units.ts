import type { AmountUnit } from "../schemas/enums";
import type { Amount, UnitConversion } from "../schemas/common";

/**
 * Unit reconciliation for the tier engine (docs/PLAN.md §5.3).
 *
 * Two kinds of conversion exist:
 *  - **Generic metric mass** (g ↔ mg ↔ mcg) — dimensionally universal, applied
 *    to any substance.
 *  - **Per-substance** (e.g. vitamin D 40 IU = 1 mcg) — carried on the registry
 *    entry because the factor depends on the molecule (§5.3).
 *
 * Units we cannot reconcile (mL, mEq, billion_cfu, percent_dv, or an IU with no
 * registry factor) return `null`: the caller must treat an unreconcilable total
 * as "cannot compare", never silently coerce it (uncertainty stays visible, §4).
 */

/** Metric mass units expressed as a factor to a common base (micrograms). */
const MASS_TO_MCG: Partial<Record<AmountUnit, number>> = {
  g: 1_000_000,
  mg: 1_000,
  mcg: 1,
};

function isMass(unit: AmountUnit): boolean {
  return unit in MASS_TO_MCG;
}

/**
 * Convert `amount` to `toUnit`, using generic metric-mass factors first and the
 * supplied per-substance `conversions` otherwise. Returns a plain number in
 * `toUnit`, or `null` when the units cannot be reconciled or the amount has no
 * value/unit.
 */
export function convertAmount(
  amount: Amount,
  toUnit: AmountUnit,
  conversions: readonly UnitConversion[] = [],
): number | null {
  const { value, unit } = amount;
  if (value === null || unit === null) return null;
  if (unit === toUnit) return value;

  // Generic metric mass conversion (g/mg/mcg) — substance-independent.
  if (isMass(unit) && isMass(toUnit)) {
    const fromFactor = MASS_TO_MCG[unit];
    const toFactor = MASS_TO_MCG[toUnit];
    if (fromFactor !== undefined && toFactor !== undefined) {
      return (value * fromFactor) / toFactor;
    }
  }

  // Per-substance conversion (e.g. IU → mcg for vitamin D). Try each factor
  // directly and in reverse, then compose with a generic mass step so an
  // "IU → mcg" factor can still answer an "IU → mg" question.
  for (const conv of conversions) {
    let intermediate: { value: number; unit: AmountUnit } | null = null;
    if (conv.from_unit === unit) {
      intermediate = { value: value * conv.factor, unit: conv.to_unit };
    } else if (conv.to_unit === unit) {
      intermediate = { value: value / conv.factor, unit: conv.from_unit };
    }
    if (intermediate === null) continue;
    if (intermediate.unit === toUnit) return intermediate.value;
    // Compose the intermediate (a mass unit) with a generic mass step.
    if (isMass(intermediate.unit) && isMass(toUnit)) {
      const fromFactor = MASS_TO_MCG[intermediate.unit];
      const toFactor = MASS_TO_MCG[toUnit];
      if (fromFactor !== undefined && toFactor !== undefined) {
        return (intermediate.value * fromFactor) / toFactor;
      }
    }
  }

  return null;
}
