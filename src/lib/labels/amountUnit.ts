import { AMOUNT_BASIS_VALUES, AMOUNT_UNIT_VALUES, type AmountBasis, type AmountUnit } from "@/lib/schemas";

/**
 * A label's unit text as this app's unit, with any nutrient-equivalent basis
 * kept beside it. Folate's DV is 400 mcg DFE, vitamin A's 900 mcg RAE and
 * niacin's 16 mg NE, so "667 mcg DFE" is 667 mcg on the DFE basis: the figure
 * stays in its mass unit and never reads as a plain weight. A unit this app
 * does not add up answers null, and the caller keeps the label's own text.
 */

const KNOWN_UNITS = new Set<string>(AMOUNT_UNIT_VALUES);
const CANONICAL = new Map<string, AmountUnit>(AMOUNT_UNIT_VALUES.map((unit) => [unit.toLowerCase(), unit]));
/** Spellings a reader of a printed label may give for a unit this app has. */
const SPELLINGS: Record<string, AmountUnit> = { "µg": "mcg", "μg": "mcg", ug: "mcg", "i.u.": "IU", "billion cfu": "billion_cfu" };
const EQUIVALENT_UNIT = /^(\S+)\s+(dfe|rae|ne|alpha-te|at)$/iu;
const BASIS: Record<string, AmountBasis> = { dfe: "DFE", rae: "RAE", ne: "NE", "alpha-te": "alpha-TE", at: "alpha-TE" };

type Mapped = { unit: AmountUnit; basis: AmountBasis | null };

function withBasis(text: string, plain: (unit: string) => AmountUnit | null): Mapped | null {
  const trimmed = text.trim();
  const whole = plain(trimmed);
  if (whole) return { unit: whole, basis: null };
  const equivalent = EQUIVALENT_UNIT.exec(trimmed);
  const mass = equivalent ? plain(equivalent[1]!.toLowerCase()) : null;
  // Only a mass can be stated as an equivalent.
  return equivalent && (mass === "mcg" || mass === "mg") ? { unit: mass, basis: BASIS[equivalent[2]!.toLowerCase()]! } : null;
}

/** "DFE" for "dfe" or "DFE"; null for anything that is not a known basis. */
export function amountBasis(text: string | null | undefined): AmountBasis | null {
  const key = text?.trim().toLowerCase() ?? "";
  return BASIS[key] ?? AMOUNT_BASIS_VALUES.find((basis) => basis.toLowerCase() === key) ?? null;
}

/**
 * A database's unit, matched exactly as this app spells it. The database's own
 * variants ("Billion CFU") are deliberately not guessed at: the amount keeps
 * the label's text and is never added up.
 */
export function amountUnit(text: string): Mapped | null {
  return withBasis(text, (unit) => (KNOWN_UNITS.has(unit) ? (unit as AmountUnit) : null));
}

/**
 * A unit as a label reader gives it. The reader is told which units to use,
 * so this only forgives case and the microgram sign ("MCG", "µg").
 */
export function readAmountUnit(text: string): Mapped | null {
  return withBasis(text, (unit) => CANONICAL.get(unit.toLowerCase()) ?? SPELLINGS[unit.toLowerCase()] ?? null);
}
