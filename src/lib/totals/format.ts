import type { AmountUnit } from "../schemas/enums";
import type { AmountBasis } from "../schemas/ingredient";

/**
 * Deterministic, locale-independent number/amount formatting for the totals
 * section (docs/PLAN.md §5.3). We format by hand rather than via
 * `toLocaleString` so output is stable across environments and snapshot tests.
 */

/** Format a number with thousands separators, trimming trailing zeros (≤2 dp). */
export function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const [intPart, fracPart] = rounded.toString().split(".");
  const sign = intPart!.startsWith("-") ? "-" : "";
  const digits = sign ? intPart!.slice(1) : intPart!;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
  return fracPart ? `${sign}${grouped}.${fracPart}` : `${sign}${grouped}`;
}

/** Format an amount + unit, e.g. `3,000 IU`, with any equivalent basis: `667 mcg DFE`. */
export function formatAmount(amount: number, unit: AmountUnit, basis?: AmountBasis | null): string {
  return `${formatNumber(amount)} ${unit}${basis ? ` ${basis}` : ""}`;
}

/**
 * A registry substance name for people to read: "vitamin d" → "Vitamin D",
 * "coenzyme q10" → "Coenzyme Q10". Single letters and letter-digit codes are
 * uppercased; unit words are not touched because substance names carry none.
 */
export function substanceDisplayName(name: string): string {
  const words = name.split(" ").map((word) => (/^[a-z]\d*$/u.test(word) ? word.toUpperCase() : word));
  const joined = words.join(" ");
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
