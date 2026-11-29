import { TAKEN_UNIT_VALUES, type Product, type TakenUnit } from "@/lib/schemas";

/**
 * Dose-form vocabulary shared by search, the editor, totals and the sheet.
 *
 * A form is free text on the record ("tablet", "pen", "eye drops"). These
 * helpers read it to decide which product-native unit a person counts, whether
 * the oral release-profile question applies at all, and how a form reads on
 * the sheet. They never derive a strength or a serving from the form.
 */

/** Forms the standard / extended / delayed release question applies to. */
const RELEASE_FORM_RE = /^(tablet|capsule|tablet or capsule|liquid|oral (solution|suspension|liquid))$/u;

/** Forms that are injected (pens, syringes, vials); listed first among prescriptions. */
export const INJECTABLE_FORM_RE = /\b(pen|syringe|cartridge|vial|injection|injectable|shot|auto-?injector)\b/iu;

/**
 * Whether the release-profile question (standard / ER / DR) applies: only to
 * oral medications in a form that comes in those releases. Supplements, and
 * every non-oral form, never need it.
 */
export function releaseApplies(product: Pick<Product, "kind" | "form">): boolean {
  if (product.kind === "supplement") return false;
  return product.form === null || RELEASE_FORM_RE.test(product.form);
}

const FORM_UNIT: ReadonlyArray<readonly [RegExp, TakenUnit]> = [
  [/\btablet$/u, "tablet"],
  [/\bcapsule$/u, "capsule"],
  [/^(liquid|vial|nebulizer solution|oral (solution|suspension|liquid))$/u, "mL"],
  [/\bsyringe$/u, "syringe"],
  [/^injection$/u, "injection"],
  [/\binhaler$/u, "puff"],
  [/\bspray$/u, "spray"],
  [/\bdrops$/u, "drop"],
];

/** The unit a person counts for a form ("tablet" → tablet, "pen" → pen), or null. */
export function formUnit(form: string | null): TakenUnit | null {
  if (!form) return null;
  const word = form.trim().toLowerCase();
  if (word === "tablet or capsule") return null;
  if ((TAKEN_UNIT_VALUES as readonly string[]).includes(word)) return word as TakenUnit;
  for (const [pattern, unit] of FORM_UNIT) if (pattern.test(word)) return unit;
  return null;
}

/** Whether a form is injected. */
export function isInjectable(form: string | null): boolean {
  return form !== null && INJECTABLE_FORM_RE.test(form);
}

/** Forms whose dose is drawn up or measured rather than counted: vials and syringes. */
const AMOUNT_FORM_RE = /^(vial|syringe|prefilled syringe|injection|injectable|shot)$/iu;

/**
 * Whether the person states how much drug they take ("3.75 mg each time")
 * instead of counting product units. A vial or a syringe filled by hand has no
 * fixed per-unit amount, so the dose is the amount drawn up; a pen, a tablet
 * or a patch is counted.
 */
export function doseIsAmount(form: string | null): boolean {
  return form !== null && AMOUNT_FORM_RE.test(form.trim());
}

const PLURAL: Partial<Record<string, string>> = {
  mL: "mL", patch: "patches", suppository: "suppositories", syringe: "syringes", spray: "sprays", gummy: "gummies",
};

/** "2 tablets", "1 patch", "3 mL". */
export function pluralUnit(unit: string, quantity: number): string {
  if (quantity <= 1 || unit === "mL") return unit;
  return PLURAL[unit] ?? `${unit}s`;
}

/** Consumer label for a catalog form word: "pen" → "Injection pen". */
export function formLabel(form: string): string {
  const label: Record<string, string> = {
    pen: "Injection pen (auto-injector)",
    "prefilled syringe": "Prefilled syringe",
    vial: "Vial for injection",
    cartridge: "Cartridge for an injection pen",
    inhaler: "Inhaler",
    "nebulizer solution": "Nebulizer solution",
  };
  return label[form] ?? form[0]!.toUpperCase() + form.slice(1);
}
