import type { AmountUnit } from "@/lib/schemas";
import { defaultRegistryIndex, lookupSubstance, type RegistryIndex } from "@/lib/registry";
import { formatAmount } from "@/lib/totals";

/**
 * Cross-check a transcribed nutrient amount against the % Daily Value printed
 * beside it. The two come from the same label line, so they must agree:
 * amount ≈ DV × percent / 100. Label databases occasionally key the wrong mass
 * unit (DSLD lists Hair/Skin/Nails Ultra's biotin as 6,000 mg; its 20,000% DV
 * of a 30 mcg reference is 6,000 mcg). A person reading a prefilled form will
 * not catch a mg/mcg swap, so this does it for them:
 *
 *   - agrees within rounding → `ok`
 *   - agrees once the mass unit is swapped (mcg ↔ mg ↔ g) → `corrected`, with
 *     the unit the % DV supports
 *   - disagrees any other way → `mismatch`, amount left as transcribed
 *
 * Only nutrients with a registry DV, a mass unit, and an adult % DV are checked.
 */

const MCG_PER: Partial<Record<AmountUnit, number>> = { mcg: 1, mg: 1_000, g: 1_000_000 };
const MASS_UNITS = ["mcg", "mg", "g"] as const;

// Labels round % DV to whole numbers, so small percentages are too coarse to check.
const MIN_PERCENT = 2;
const LOW = 0.7;
const HIGH = 1.4;

export type DailyValueCheck =
  | { status: "ok" | "unchecked" }
  | { status: "corrected"; unit: AmountUnit; message: string }
  | { status: "mismatch"; message: string };

export interface DailyValueInput {
  /** Registry substance name, e.g. "biotin". */
  substance: string | null;
  value: number;
  unit: AmountUnit;
  percentDv: number;
  /** Ingredient name as listed, for the message. */
  label: string;
}

function ratio(value: number, unit: AmountUnit, expectedMcg: number): number | null {
  const per = MCG_PER[unit];
  return per === undefined ? null : (value * per) / expectedMcg;
}

export function checkAgainstDailyValue(input: DailyValueInput, index: RegistryIndex = defaultRegistryIndex): DailyValueCheck {
  const dv = lookupSubstance(index, input.substance)?.nutrient?.dv;
  const dvPer = dv ? MCG_PER[dv.unit] : undefined;
  if (!dv || dvPer === undefined || input.percentDv < MIN_PERCENT) return { status: "unchecked" };
  const expectedMcg = dv.amount * dvPer * (input.percentDv / 100);
  const current = ratio(input.value, input.unit, expectedMcg);
  if (current === null) return { status: "unchecked" };
  if (current >= LOW && current <= HIGH) return { status: "ok" };

  const listed = formatAmount(input.value, input.unit);
  const percent = `${input.percentDv.toLocaleString("en-US")}% Daily Value`;
  const swap = MASS_UNITS.find((unit) => {
    const r = ratio(input.value, unit, expectedMcg);
    return unit !== input.unit && r !== null && r >= LOW && r <= HIGH;
  });
  if (swap) {
    return {
      status: "corrected",
      unit: swap,
      message: `${input.label}: changed ${listed} to ${formatAmount(input.value, swap)} to match its ${percent}.`,
    };
  }
  return {
    status: "mismatch",
    message: `${input.label}: ${listed} doesn't match its ${percent}. Check your bottle.`,
  };
}
