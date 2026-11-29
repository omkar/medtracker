import { TAKEN_UNIT_VALUES, type Product, type Regimen, type ScheduleKind } from "@/lib/schemas";
import { formUnit, pluralUnit } from "@/lib/forms";
import { timesPerDay } from "@/lib/totals/schedule";

export const TAKEN_UNITS = TAKEN_UNIT_VALUES;
/** Units a dose can be stated in directly ("3.75 mg each time") rather than counted. */
export const AMOUNT_DOSE_UNITS = ["mg", "mcg", "g", "units", "mL"] as const;
export function isAmountDoseUnit(unit: string | null): boolean {
  return unit !== null && unit !== "mL" && (AMOUNT_DOSE_UNITS as readonly string[]).includes(unit);
}
export const SCHEDULE_LABEL: Record<ScheduleKind, string> = {
  daily: "Once daily", twice_daily: "Twice daily",
  three_times_daily: "3 times daily", four_times_daily: "4 times daily",
  every_other_day: "Every other day", three_times_weekly: "3 times a week", twice_weekly: "Twice a week",
  weekly: "Once a week", every_two_weeks: "Every 2 weeks", monthly: "Once a month",
  as_needed: "As needed", custom_note: "Custom schedule",
};
export function knownTakenUnit(unit: string | null): boolean {
  return TAKEN_UNITS.some(u => u === unit) || isAmountDoseUnit(unit);
}
export function amountLabel(unit: string | null): string {
  if (unit === "mL") return "mL per dose";
  if (unit === "tablet") return "Tablets per dose";
  if (unit === "capsule") return "Capsules per dose";
  return "Amount per dose";
}
const number = (n: number) => n === 0.5 ? "½" : n.toLocaleString("en-US", { maximumSignificantDigits: 12 });
/** The schedule as the person reads it; a custom schedule shows their own words. */
export function scheduleLabel(regimen: Pick<Regimen, "schedule" | "schedule_note">): string | null {
  if (regimen.schedule === null) return null;
  if (regimen.schedule === "custom_note" && regimen.schedule_note) return regimen.schedule_note;
  return SCHEDULE_LABEL[regimen.schedule];
}
export function productStrengthLabel(product: Product): string | null {
  const strength = product.strength;
  if (strength?.amount.value !== null && strength?.amount.value !== undefined &&
      strength.amount.unit !== null && strength.per_quantity !== null && strength.per_unit !== null) {
    const amount = `${number(strength.amount.value)} ${strength.amount.unit}`;
    return strength.per_quantity === 1 && strength.per_unit !== "mL"
      ? `${amount} per ${strength.per_unit}`
      : `${amount} per ${number(strength.per_quantity)} ${strength.per_unit}`;
  }
  return product.strength_text;
}
/**
 * The stored label name as a reader should see it: a catalog name that still
 * offers two forms ("Ibuprofen tablet or capsule") names the form the person
 * picked, and a name typed all in lower case ("biotin 5000") starts with a
 * capital. The stored name is unchanged.
 */
function readableName(product: Product): string {
  let name = product.label_name.trim();
  const form = product.form?.trim().toLowerCase();
  const either = /\b(\w+) or (\w+)$/iu.exec(name);
  if (form && either && [either[1]!.toLowerCase(), either[2]!.toLowerCase()].includes(form)) {
    name = `${name.slice(0, either.index)}${form}`;
  }
  if (name === name.toLowerCase()) name = name.charAt(0).toUpperCase() + name.slice(1);
  return name;
}
/**
 * The product as it reads on the list and the sheet: the label name with the
 * confirmed per-unit strength spliced in before the form word, so a picked
 * "2.5 mg tablet" reads "Minoxidil 2.5 mg tablet". Names that already carry
 * a strength are left alone.
 */
export function productDisplayName(product: Product): string {
  const name = readableName(product);
  const strength = product.strength;
  if (!strength?.confirmed || strength.amount.value === null || strength.amount.unit === null ||
      strength.per_quantity !== 1 || strength.per_unit === null || strength.per_unit === "mL") return name;
  if (/\d/u.test(name)) return name;
  const short = `${number(strength.amount.value)} ${strength.amount.unit}`;
  const form = product.form?.trim();
  if (form && name.toLowerCase().endsWith(` ${form.toLowerCase()}`)) {
    return `${name.slice(0, name.length - form.length - 1)} ${short} ${name.slice(name.length - form.length)}`;
  }
  return `${name} ${short}`;
}
export function doseSummary(product: Product, regimen: Regimen): string {
  const quantity = regimen.dose_quantity;
  const unit = regimen.dose_unit;
  let usage = "Directions not confirmed";
  if (regimen.confirmed) {
    const amount = quantity === null ? "" : number(quantity);
    const taken = unit === null ? quantity === null ? "" : "(unit not recorded)" : quantity === null ? "" : isAmountDoseUnit(unit) ? unit : knownTakenUnit(unit) ? pluralUnit(unit, quantity) : unit;
    const schedule = scheduleLabel(regimen);
    const frequency = regimen.prn === true ? "as needed" : schedule ? regimen.schedule === "custom_note" && regimen.schedule_note ? schedule : schedule.toLowerCase() : quantity === null ? "" : "(frequency not recorded)";
    usage = [amount, taken, frequency].filter(Boolean).join(" ") || "Directions not recorded";
  }
  const strength = product.strength;
  // A dose stated as an amount of drug ("3.75 mg once a week") is complete in
  // itself: the label strength (a vial's "2.5 mg per ½ mL") is extra detail
  // for the product's own details, and beside the dose it reads as a contradiction.
  if (regimen.confirmed && quantity !== null && isAmountDoseUnit(unit)) {
    const perDay = regimen.prn === true ? null : timesPerDay(regimen.schedule);
    const daily = perDay !== null && perDay > 1 ? `${number(quantity * perDay)} ${unit} per day` : null;
    return [usage, daily].filter(Boolean).join(" · ");
  }
  const verified = product.facts_confirmed && strength?.confirmed && strength.amount.value !== null && strength.amount.unit !== null && strength.per_quantity !== null && strength.per_unit !== null;
  if (!verified || !strength) {
    // A supplement's amounts live in its ingredient list, so no strength is not a gap.
    if (product.facts_confirmed && !strength && !product.strength_text && product.kind === "supplement") return usage;
    return `${usage} · ${!product.facts_confirmed ? "details not confirmed" : strength?.amount.value !== null && strength?.amount.value !== undefined || product.strength_text ? "strength not confirmed" : "strength not recorded"}`;
  }
  const { amount, per_quantity: per, per_unit: basis } = strength;
  const each = productStrengthLabel(product)!;
  const mass = regimen.confirmed && quantity !== null && unit === basis
    ? amount.value! * (quantity / per!) : null;
  if (mass === null || !Number.isFinite(mass) || mass <= 0) return `${usage} · ${each}`;
  // A per-day figure only for whole doses each day; weekly would read as a fraction.
  const perDay = regimen.prn === true ? null : timesPerDay(regimen.schedule);
  const daily = perDay !== null && perDay >= 1 ? perDay : null;
  const perDayText = daily ? `${number(mass * daily)} ${amount.unit} per day` : null;
  if (per === 1 && basis !== null && basis !== "mL") {
    // Pills read as one line: "2 × 5 mg tablets twice daily · 20 mg per day".
    // A total is added only when it differs from one pill, and per dose only
    // when there is no daily total to show.
    const frequency = usage.slice(`${number(quantity!)} ${pluralUnit(basis, quantity!)}`.length);
    const pills = `${number(quantity!)} × ${number(amount.value!)} ${amount.unit} ${pluralUnit(basis, quantity!)}${frequency.startsWith(" (") ? frequency : `,${frequency}`}`;
    const single = quantity === 1 && (daily ?? 1) === 1;
    return [pills, single ? null : perDayText ?? `${number(mass)} ${amount.unit} per dose`].filter(Boolean).join(" · ");
  }
  // "Per dose" only when it adds something: not when one dose is exactly the
  // labelled amount, and not when it equals the daily total.
  const perDose = quantity === per || daily === 1 ? null : `${number(mass)} ${amount.unit} per dose`;
  return [usage, each, perDose, perDayText].filter(Boolean).join(" · ");
}
export { formUnit };
