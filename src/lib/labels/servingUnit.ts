import type { TakenUnit } from "@/lib/schemas";

/**
 * The unit a label's serving is counted in, from the database's wording
 * ("Caplet(s)", "Vegetarian Capsule(s)", "Gummy(ies)"). A unit this app does
 * not count ("Packet(s)", "Teaspoon(s)") is kept as the label words it.
 */
const SERVING_UNIT: ReadonlyArray<readonly [RegExp, TakenUnit]> = [
  [/\bcaplets?$/u, "caplet"],
  [/\b(tablets?|tabs?)$/u, "tablet"],
  [/\b(soft ?gels?)$/u, "softgel"],
  [/\b(capsules?|v?caps?|veg(gie)? ?caps?)$/u, "capsule"],
  [/\bgumm(y|ies)$/u, "gummy"],
  [/\blozenges?$/u, "lozenge"],
  [/\bscoops?$/u, "scoop"],
  [/\bdrops?$/u, "drop"],
  [/\bsprays?$/u, "spray"],
  [/^(ml|milliliters?)$/u, "mL"],
];

export function servingUnitOf(text: string): string | null {
  const words = text.replace(/\((s|ies|es)\)/giu, "").trim().toLowerCase();
  if (!words) return null;
  return SERVING_UNIT.find(([pattern]) => pattern.test(words))?.[1] ?? words;
}
