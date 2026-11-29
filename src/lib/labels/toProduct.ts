import { Product, Regimen, type IngredientNode, type QuantityStatus } from "@/lib/schemas";
import { matchIngredientName } from "@/lib/registry";
import { labelImageUrls, labelPageUrl, sameUpc, type DsldLabel, type DsldRow } from "./dsld";
import { amountUnit } from "./amountUnit";
import { servingUnitOf } from "./servingUnit";

export { servingUnitOf };
import { checkAgainstDailyValue } from "./unitCheck";

/**
 * Map a DSLD label to an unsaved `{ product, regimen }` the person reviews in
 * the record editor. Amounts are carried as the database lists them, per label
 * serving, except where the % DV cross-check proves a mass-unit slip
 * (`unitCheck.ts`). Nothing is inferred: a blend member the label gives no
 * amount for stays without one, and how the person takes it is left for them.
 *
 * Nested rows come in two shapes:
 *   - a form of the same nutrient ("Folate 667 mcg DFE" → "L-5-MTHF 400 mcg"):
 *     folded into the parent's label text, never a second line that would be
 *     added up with the first;
 *   - parts of a complex ("BioCell Collagen 500 mg providing hydrolyzed
 *     collagen 300 mg, chondroitin 100 mg…"): listed as their own lines with
 *     the amounts the label gives, or, when the label gives none (a
 *     proprietary blend), as blend members with no amount.
 */

export interface LabelNote {
  ingredient: string;
  status: "corrected" | "mismatch";
  message: string;
}

export interface LabelDraft {
  product: Product;
  regimen: Regimen;
  notes: LabelNote[];
  source: { id: string; url: string; thumbnailUrl: string; imageUrl: string; entryDate: string; name: string; brand: string | null };
}

function quantityStatus(operator: string): QuantityStatus {
  if (operator === "<" || operator === "<=" || operator === "≤") return "declared_maximum";
  if (operator === ">" || operator === ">=" || operator === "≥") return "declared_minimum";
  return "declared_exact";
}

/** "Zinc (as Zinc Citrate)"; an other ingredient's parts read "Capsule (Cellulose, Water)". */
function displayName(row: Pick<DsldRow, "name" | "forms">, fallbackPrefix: string | null = "as"): string {
  if (row.forms.length === 0) return row.name;
  const prefix = row.forms[0]!.prefix?.trim() || fallbackPrefix;
  return `${row.name} (${prefix ? `${prefix} ` : ""}${row.forms.map((f) => f.name).join(", ")})`;
}

function servingQuantity(row: DsldRow) {
  return row.quantity.find((q) => q.servingSizeOrder === 1) ?? row.quantity[0] ?? null;
}

function sourceText(row: DsldRow): string | null {
  const q = servingQuantity(row);
  if (!q || q.unit === "NP" || q.quantity <= 0) return null;
  return `${q.quantity.toLocaleString("en-US")} ${q.unit}`;
}

function substanceOf(row: DsldRow): string | null {
  return matchIngredientName(displayName(row)) ?? (row.ingredientGroup ? matchIngredientName(row.ingredientGroup) : null);
}

function node(name: string, substance: string | null, patch: Partial<IngredientNode> = {}): IngredientNode {
  return {
    name,
    matched_registry_substance: substance,
    amount: { value: null, unit: null },
    quantity_status: "not_declared",
    label_section: "active",
    provenance: { method: "label_database", source_text: null, has_source_evidence: false },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
    ...patch,
  };
}

function leaf(row: DsldRow, name: string, notes: LabelNote[]): IngredientNode {
  const substance = substanceOf(row);
  const q = servingQuantity(row);
  const text = sourceText(row);
  const mapped = q ? amountUnit(q.unit) : null;
  const unit = mapped?.unit ?? null;
  if (!q || text === null) return node(name, substance, { provenance: { method: "label_database", source_text: null, has_source_evidence: false } });
  if (unit === null) {
    // A unit we don't add up (e.g. "billion CFU" spelled differently): keep the label text.
    return node(name, substance, { quantity_status: "unit_unmapped", provenance: { method: "label_database", source_text: text, has_source_evidence: true } });
  }
  let finalUnit = unit;
  const percent = q.dailyValueTargetGroup.find((g) => /adult/iu.test(g.name) && !/pregnan|lactat/iu.test(g.name))?.percent ?? null;
  if (percent !== null) {
    const check = checkAgainstDailyValue({ substance, value: q.quantity, unit, percentDv: percent, label: row.name });
    if (check.status === "corrected") {
      finalUnit = check.unit;
      notes.push({ ingredient: row.name, status: "corrected", message: check.message });
    } else if (check.status === "mismatch") {
      notes.push({ ingredient: row.name, status: "mismatch", message: check.message });
    }
  }
  return node(name, substance, {
    amount: { value: q.quantity, unit: finalUnit },
    amount_basis: mapped?.basis ?? null,
    quantity_status: quantityStatus(q.operator),
    provenance: { method: "label_database", source_text: text, has_source_evidence: true },
  });
}

function rows(row: DsldRow, notes: LabelNote[]): IngredientNode[] {
  const parent = leaf(row, displayName(row), notes);
  if (row.nestedRows.length === 0) return [parent];
  const sameNutrient = row.nestedRows.filter((child) => {
    const s = substanceOf(child);
    return (s !== null && s === parent.matched_registry_substance) || (!!child.ingredientGroup && child.ingredientGroup.split(" (")[0] === row.ingredientGroup?.split(" (")[0]);
  });
  const parts = row.nestedRows.filter((child) => !sameNutrient.includes(child));
  if (sameNutrient.length > 0) {
    const forms = sameNutrient.map((child) => [child.name, sourceText(child)].filter(Boolean).join(" ")).join(", ");
    parent.provenance = { ...parent.provenance, source_text: [parent.provenance.source_text, `(${forms})`].filter(Boolean).join(" ") };
    // An equivalent amount ("667 mcg DFE") restated as one named form with a
    // plain weight ("L-5-MTHF 400 mcg"): keep both, as the label prints them.
    // Other nested rows (a complex "providing" part of itself) are not the same
    // amount restated, so they stay in the source text only.
    const only = sameNutrient.length === 1 ? sameNutrient[0]! : null;
    const q = only ? servingQuantity(only) : null;
    const formUnitMapped = q && sourceText(only!) !== null ? amountUnit(q.unit) : null;
    if (only && q && formUnitMapped && formUnitMapped.basis === null && parent.amount.value !== null && parent.amount_basis) {
      parent.amount_form = { name: only.name, amount: { value: q.quantity, unit: formUnitMapped.unit } };
    }
  }
  if (parts.length === 0) return [parent];
  if (parts.every((child) => sourceText(child) !== null)) {
    return [parent, ...parts.map((child) => leaf(child, `${displayName(child)} (in ${row.name})`, notes))];
  }
  // A proprietary blend: the label gives the total, not each member's amount.
  return [{
    ...parent,
    quantity_status: parent.amount.value === null ? "not_declared" : "proprietary_blend_total",
    is_proprietary_blend: true,
    children: parts.map((child) => node(displayName(child), substanceOf(child), { quantity_status: "included_in_parent_total_not_declared" })),
  }];
}

/** Serving units that are also the product's form: what you count is what it is. */
const FORM_UNITS: ReadonlySet<string> = new Set(["tablet", "caplet", "capsule", "softgel", "gummy", "lozenge"]);

/**
 * The database's physical state, in this app's form words. Its catch-all
 * values ("Other (e.g. tea bag)", "Unknown") say nothing about the product, so
 * they are not a form.
 */
const PHYSICAL_STATE: ReadonlyArray<readonly [RegExp, string]> = [
  [/soft ?gel/u, "softgel"],
  [/capsule/u, "capsule"],
  [/tablet|pill/u, "tablet"],
  [/gumm|jelly/u, "gummy"],
  [/lozenge/u, "lozenge"],
  [/liquid/u, "liquid"],
  [/powder/u, "powder"],
  [/^bar$/u, "bar"],
];

/**
 * A product's form: the label's own serving unit when it names one ("1
 * Caplet"), since the database's physical state is coarser and sometimes a
 * catch-all; otherwise the physical state, or nothing.
 */
export function labelForm(physicalState: string | null, servingUnit: string | null): string | null {
  if (servingUnit && FORM_UNITS.has(servingUnit)) return servingUnit;
  const state = physicalState?.trim().toLowerCase() ?? "";
  return PHYSICAL_STATE.find(([pattern]) => pattern.test(state))?.[1] ?? null;
}

/**
 * `barcode` is the number read off the person's bottle, when that is how they
 * found this label. Only a number equal to the label's own UPC marks the draft
 * as checked against the bottle; a label reached any other way starts
 * unchecked (`bottle_check: null`).
 */
export function labelToDraft(label: DsldLabel, id: string = crypto.randomUUID(), barcode: string | null = null): LabelDraft {
  const notes: LabelNote[] = [];
  const ingredients = [
    ...label.ingredientRows.flatMap((row) => rows(row, notes)),
    ...(label.otheringredients?.ingredients ?? []).map((other) =>
      node(displayName(other, null), null, { label_section: "other" })),
  ];
  const serving = label.servingSizes[0];
  const servingUnit = serving ? servingUnitOf(serving.unit) : null;
  const formWord = labelForm(label.physicalState?.langualCodeDescription ?? null, servingUnit);
  const name = label.fullName.trim();

  const product = Product.parse({
    id,
    label_name: name,
    kind: "supplement",
    form: formWord,
    brand: label.brandName,
    source: "label_database",
    label_reference: { database: "dsld", id: String(label.id), entry_date: label.entryDate ?? null },
    bottle_check: barcode && sameUpc(label.upcSku, barcode) ? { method: "barcode", checked_at: new Date().toISOString() } : null,
    // The person confirms the facts against their bottle before saving.
    facts_confirmed: false,
    serving: serving ? { quantity: serving.minQuantity === serving.maxQuantity ? serving.minQuantity : null, unit: servingUnit } : null,
    consumer_medication_bucket: {
      display_name: name,
      release_bucket: "unknown",
      user_needs_to_choose_release_profile: true,
      hint: null,
      confidence: 1,
    },
    ingredients,
  });
  const regimen = Regimen.parse({ product_id: id, dose_unit: servingUnit, confirmed: true });
  return {
    product,
    regimen,
    notes,
    source: { id: String(label.id), url: labelPageUrl(label.id), thumbnailUrl: labelImageUrls(label.id).thumbnail, imageUrl: labelImageUrls(label.id).full, entryDate: label.entryDate, name, brand: label.brandName },
  };
}
