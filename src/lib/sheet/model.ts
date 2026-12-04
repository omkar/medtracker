import { doseSummary, productDisplayName } from "@/lib/dose";
import { pluralUnit, releaseApplies } from "@/lib/forms";
import { bottleCheckNote } from "@/lib/labels/bottle";
/**
 * The Doctor Sheet model (docs/PLAN.md §5.4) — the hero artifact's data shape.
 *
 * A pure projection of (products, regimens) into the four ordered sheet
 * sections, composed from the three upstream mechanisms:
 *  - §4.1 placement (`orderProducts`) → which section a product's row is in,
 *  - §4.2 tiers + §5.3 totals (`computeDailyTotals`) → the aggregate view,
 *  - the shared §6 schemas → the frozen `sheet_snapshot` payload.
 *
 * Sections (§5.4), in order:
 *   1. Prescriptions (Rx)
 *   2. OTC & supplements (OTC actives → standalone supplements → multivitamins)
 *   3. Ingredients by product (every product's complete label breakdown, as
 *      amounts per day where the dose is confirmed, else per label serving)
 *   4. Combined across products (each substance that comes from two or more
 *      products, added up per day with every product's part, plus any daily
 *      amount at or above its NIH upper intake level)
 *
 * The scaling promise (§5.4): sections 1–2 are the "always on page 1" content;
 * the ingredient sections follow, on page 1 when they fit. Every product appears
 * in section 1 or 2; only *ingredients* are ever on later pages.
 *
 * Reproducibility (validation rule 10): a snapshot renders identically after
 * registry updates. `modelFromSnapshot` reads ONLY the frozen payload — it takes
 * no registry — so its output cannot drift when the registry changes. The
 * registry-sensitive aggregate (section 4 totals, parts and UL notes) is frozen into
 * the payload at generation time by `buildSheetSnapshot`.
 */
import type { AmountUnit, LabelSection, ProductKind, SignificanceTier, AggregationCompleteness } from "../schemas/enums";
import type { Amount } from "../schemas/common";
import type { AmountBasis, IngredientNode } from "../schemas/ingredient";
import type { Product } from "../schemas/product";
import type { Regimen } from "../schemas/regimen";
import type { SubstanceTotal } from "../schemas/sheet";
import { SheetSnapshot, type SheetSnapshotPayload } from "../schemas/sheet";
import { defaultRegistryIndex, type RegistryIndex } from "../registry/index";
import { orderProducts } from "../tiers/placement";
import { combinedAcrossProducts, type SubstanceDailyTotal } from "../totals/totals";
import { hasDaysOff, servingsOnDayTaken, servingsPerDay } from "../totals/schedule";
import { formatAmount, substanceDisplayName } from "../totals/format";

// --- model types ------------------------------------------------------------

export interface SheetProductRow {
  productId: string;
  productName: string;
  kind: ProductKind;
  /** 1 = prescriptions, 2 = OTC & supplements (§5.4). */
  section: 1 | 2;
  /** One-line "how it's taken" summary (dose · schedule · timing). */
  regimenSummary: string;
}

/** One product's part of a combined row, in the label's wording. */
export interface SheetCombinedSource {
  productName: string;
  /** As the label words it: "Vitamin D3 (as cholecalciferol)". */
  ingredientName: string;
  /** "1,000 IU" per day, or why it is not counted ("amount not stated"). */
  amountDisplay: string;
}

export interface SheetCombinedRow {
  /** Registry name ("vitamin d"); stable key. */
  substance: string;
  /** For people: "Vitamin D". */
  displayName: string;
  tier: SignificanceTier;
  /** Rendered daily-total string (honesty-aware). */
  totalDisplay: string;
  completeness: AggregationCompleteness;
  sourceProductCount: number;
  /** Neutral above-UL note with citation, or null (§5.3, §8). */
  aboveUlNote: string | null;
  sources: SheetCombinedSource[];
}

export interface SheetDetailIngredient {
  name: string;
  /** 0 = top-level ingredient; 1 = a proprietary-blend member. */
  depth: number;
  /**
   * The amount per day when the entry's basis is `daily` ("3,000 mcg"), else
   * the label amount per serving; "—" for a blend member, "amount not stated"
   * when the label gives none, "proprietary blend" for a blend without a total.
   * Registry-free.
   */
  amountDisplay: string;
  labelSection: LabelSection;
  isBlend: boolean;
}

export interface SheetDetailEntry {
  productId: string;
  productName: string;
  /**
   * `daily`: amounts are what the person takes per day, scaled from the label
   * serving by the confirmed dose (never estimated for blends or unstated
   * amounts). `day_taken`: the schedule has days off (every other day, a few
   * times a week, weekly), so amounts are what is taken on a day it is taken,
   * never an average that matches no real day. `label`: the dose is not
   * confirmed or has no serving basis, so amounts are as printed per label
   * serving.
   */
  basis: "daily" | "day_taken" | "label";
  /**
   * What the amounts are: "per day, from 1 capsule once daily (label serving:
   * 2 capsules)", "on days taken, from 1 tablet every other day (label
   * serving: 1 tablet)", or "per label serving of 2 capsules · daily amounts
   * need a confirmed dose", so a label amount is never read as the dose taken.
   */
  servingNote: string | null;
  ingredients: SheetDetailIngredient[];
}

export interface SheetModel {
  personName: string | null;
  generatedAt: string;
  productCount: number;
  section1: SheetProductRow[];
  section2: SheetProductRow[];
  /** Section 3: every product's ingredients, per day where confirmed. */
  section3Detail: SheetDetailEntry[];
  /** Section 4: substances from two or more products, added up per day. */
  section4Combined: SheetCombinedRow[];
}

export interface SheetInput {
  personName?: string | null;
  generatedAt: string;
  products: readonly Product[];
  regimens: readonly Regimen[];
}

// --- regimen / ingredient formatting (pure, registry-free) ------------------

const TIMING_LABEL: Record<NonNullable<Regimen["timing"]>, string> = {
  morning: "morning",
  evening: "evening",
  bedtime: "bedtime",
  with_food: "with food",
  empty_stomach: "empty stomach",
};

function regimenSummary(product: Product, regimen: Regimen | null): string {
  if (!regimen) return "Directions not recorded";
  if (!regimen.confirmed) return ["Directions not confirmed", regimen.prescribed_directions ? `Prescribed: ${regimen.prescribed_directions}` : null, regimen.notes ? `Recorded notes: ${regimen.notes}` : null].filter(Boolean).join(" · ");
  const parts = [doseSummary(product, regimen)];
  if (regimen.timing) parts.push(TIMING_LABEL[regimen.timing]);
  if (regimen.prn && regimen.schedule !== "as_needed") parts.push("as needed");
  if (regimen.prescribed_directions) parts.push(`Prescribed: ${regimen.prescribed_directions}`);
  if (regimen.notes) parts.push(`Actual use / notes: ${regimen.notes}`);
  return parts.join(" · ");
}

/**
 * Nutrients a label prints in two units, where one is the other by definition.
 * Vitamin D: 1 mcg = 40 IU, and prescribers still think of it in IU. Vitamin A
 * and E are left out on purpose: their IU depends on the form (retinol or
 * beta-carotene, natural or synthetic), which the amount alone does not say.
 * A fixed definition, not a registry lookup, so a frozen snapshot prints the
 * same forever.
 */
const SECOND_UNIT: Record<string, ReadonlyArray<{ unit: AmountUnit; also: AmountUnit; factor: number }>> = {
  "vitamin d": [{ unit: "mcg", also: "IU", factor: 40 }, { unit: "IU", also: "mcg", factor: 1 / 40 }],
};

/** The same amount in the nutrient's other label unit ("2,000 IU" beside 50 mcg), or null. */
function inSecondUnit(node: IngredientNode, factor: number): string | null {
  if (node.amount_basis || !node.matched_registry_substance) return null;
  const pair = SECOND_UNIT[node.matched_registry_substance]?.find((p) => p.unit === node.amount.unit);
  return pair ? formatAmount(node.amount.value! * factor * pair.factor, pair.also) : null;
}

/**
 * An amount with its equivalent basis and whatever the label restates it as,
 * scaled alike: the named form, "333.5 mcg DFE (200 mcg L-5-MTHF)", or the
 * nutrient's second unit, "50 mcg (2,000 IU)".
 */
function nodeAmount(node: IngredientNode, factor: number): string {
  const main = formatAmount(node.amount.value! * factor, node.amount.unit!, node.amount_basis);
  const form = node.amount_form;
  if (form && form.amount.value !== null && form.amount.unit !== null) {
    return `${main} (${formatAmount(form.amount.value * factor, form.amount.unit)} ${form.name})`;
  }
  const also = inSecondUnit(node, factor);
  return also ? `${main} (${also})` : main;
}

/**
 * One ingredient line. With a daily factor (label servings taken per day), a
 * declared exact amount or a declared blend total is scaled to the day; any
 * other stated amount stays as printed and says so. A blend member never gets
 * an amount of its own (docs/CLINICAL_DATA.md).
 */
function amountDisplay(node: IngredientNode, depth: number, factor: number | null): string {
  if (depth > 0 && node.amount.value === null) return "—";
  if (node.amount.value !== null && node.amount.unit !== null) {
    const scalable = node.quantity_status === "declared_exact" || node.quantity_status === "proprietary_blend_total";
    if (factor !== null && scalable) return nodeAmount(node, factor);
    return factor !== null ? `${nodeAmount(node, 1)} per label serving` : nodeAmount(node, 1);
  }
  if (node.is_proprietary_blend) return "proprietary blend";
  // An inactive ingredient (capsule shell, filler) is listed by name, dimmed; a
  // label never states its amount, so saying so would read as something missing.
  if (node.label_section === "other") return "";
  return "amount not stated";
}

function flattenIngredients(nodes: readonly IngredientNode[], factor: number | null, depth = 0): SheetDetailIngredient[] {
  const out: SheetDetailIngredient[] = [];
  for (const node of nodes) {
    out.push({
      name: node.name,
      depth,
      amountDisplay: amountDisplay(node, depth, factor),
      labelSection: node.label_section,
      isBlend: node.is_proprietary_blend,
    });
    if (node.children.length > 0) {
      out.push(...flattenIngredients(node.children, factor, depth + 1));
    }
  }
  return out;
}

const RELEASE_WORDS: Record<string, RegExp> = {
  extended_release: /\b(ER|XR|SR|CR|LA|extended)\b/iu,
  delayed_release: /\b(DR|EC|delayed|enteric)\b/iu,
  enteric_coated: /\b(EC|enteric)\b/iu,
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** Whether the text already names the form ("2 capsules once daily" → capsule). */
function mentionsForm(text: string | null, form: string): boolean {
  if (!text) return false;
  const words = [form, pluralUnit(form, 2)].map(escapeRegExp).join("|");
  return new RegExp(`\\b(${words})\\b`, "iu").test(text);
}

/**
 * The open release question in the shared vocabulary for unknowns: "not sure"
 * when the person answered so (with the form when that is open too), else
 * "not recorded".
 */
export function unknownReleaseNote(product: Pick<Product, "form" | "consumer_medication_bucket">): string {
  if (!product.consumer_medication_bucket.user_needs_to_choose_release_profile) return "release not recorded";
  return product.form ? "release not sure" : "form or release not sure";
}

/**
 * Name, brand, strength, form and release without repeating what the label
 * name already says. The form is also left out when the text printed beside
 * the name (the directions, or the detail heading's "per day, from 2
 * capsules…") already names it. A standard (immediate) release is the default
 * and goes unstated; an unrecorded release is called out only where the
 * release question applies (oral medications), never for a pen, a patch or a
 * supplement. Facts taken from a database label that was never compared with
 * the bottle say so ("from a 2023 database label, not checked against the
 * bottle"), so a reader knows the amounts may be an older printing's.
 */
function productName(product: Product, besideName: string | null = null): string {
  const name = productDisplayName(product);
  const has = (text: string) => name.toLowerCase().includes(text.toLowerCase());
  const bucket = product.consumer_medication_bucket;
  const release = bucket.release_bucket;
  // A confirmed strength is spliced into the name; label text already in the name is not repeated.
  const strengthShown = (product.strength?.confirmed && /\d/u.test(name)) || (product.strength_text !== null && has(product.strength_text));
  return [
    product.brand && !has(product.brand) ? `${name} (${product.brand})` : name,
    strengthShown ? null : product.strength_text,
    product.form && !has(product.form) && !mentionsForm(besideName, product.form) ? product.form : null,
    !releaseApplies(product) ? null
      : release === "unknown" ? unknownReleaseNote(product)
      : release === "standard" || RELEASE_WORDS[release]?.test(name) ? null : release.replaceAll("_", " "),
    !product.facts_confirmed ? "facts not confirmed" : null,
    // A label picked from the database that nobody compared with the bottle.
    bottleCheckNote(product),
  ].filter(Boolean).join(" · ");
}

function productRow(product: Product, section: 1 | 2, regimen: Regimen | null): SheetProductRow {
  const summary = regimenSummary(product, regimen);
  return {
    productId: product.id,
    productName: productName(product, summary),
    kind: product.kind,
    section,
    regimenSummary: summary,
  };
}

function servingText(product: Pick<Product, "serving">): string | null {
  const serving = product.serving;
  if (!serving || serving.quantity === null || serving.unit === null) return null;
  return `${serving.quantity} ${pluralUnit(serving.unit, serving.quantity)}`;
}

/**
 * Label servings the person takes in a day, or null when the sheet cannot say:
 * facts unreviewed, no regimen, dose not confirmed, PRN, or no serving basis in
 * the regimen's own unit. Null means the detail shows label amounts instead.
 * On a schedule with days off it is the servings on a day taken: the detail
 * lists what the person swallows that day, and the combined section carries
 * the average.
 */
function dailyFactor(product: Product, regimen: Regimen | null): { factor: number; basis: "daily" | "day_taken" } | null {
  if (!product.facts_confirmed || !regimen) return null;
  const daysOff = hasDaysOff(regimen.schedule);
  const factor = daysOff ? servingsOnDayTaken(regimen, product.serving) : servingsPerDay(regimen, product.serving);
  return factor === null ? null : { factor, basis: daysOff ? "day_taken" : "daily" };
}

/**
 * Why a product with a recorded serving shows label amounts instead of what
 * is taken in a day. The first thing missing is named, so a confirmed dose on
 * a schedule that cannot be counted is not told to confirm its dose.
 */
function labelAmountsReason(product: Product, regimen: Regimen | null): string {
  if (!product.facts_confirmed) return "daily amounts need the product details confirmed";
  if (!regimen || !regimen.confirmed || regimen.dose_quantity === null || regimen.dose_unit === null) return "daily amounts need a confirmed dose";
  if (regimen.prn || regimen.schedule === "as_needed") return "taken as needed, so there is no daily amount";
  if (regimen.schedule === null) return "daily amounts need how often it is taken";
  if (regimen.schedule === "custom_note") return "no fixed daily amount on this schedule";
  return "the dose is not counted in label servings";
}

function detailEntry(product: Product, regimen: Regimen | null): SheetDetailEntry {
  const daily = dailyFactor(product, regimen);
  const serving = servingText(product);
  const servingNote = daily !== null && regimen
    ? `${daily.basis === "day_taken" ? "on days taken" : "per day"}, from ${doseSummary(product, regimen)}${serving ? ` (label serving: ${serving})` : ""}`
    : product.ingredients.length === 0 ? null
    : serving ? `per label serving of ${serving} · ${labelAmountsReason(product, regimen)}`
    : "per label serving · serving size not recorded";
  return {
    productId: product.id,
    productName: productName(product, servingNote),
    basis: daily?.basis ?? "label",
    servingNote,
    ingredients: flattenIngredients(product.ingredients, daily?.factor ?? null),
  };
}

// --- combined across products (section 4) -----------------------------------

/**
 * Significance tier for a combined row (§4.2): its registry default tier,
 * elevated to `notable` when the daily total reaches the UL. Frozen into the
 * snapshot.
 */
function aggregateTier(total: SubstanceDailyTotal): SignificanceTier {
  if (total.aboveUl) return "notable";
  return total.entry?.default_tier ?? "notable";
}

/** A product's part of a combined row: its amount, with how an average came about ("32.5 mg on average (65 mg every other day)"). */
function sourceAmountDisplay(amount: Amount | null, basis: AmountBasis | null, note: string | null): string {
  if (amount && amount.value !== null && amount.unit !== null) return [formatAmount(amount.value, amount.unit, basis), note].filter(Boolean).join(" ");
  return note ?? "amount not stated";
}

/** Sheet names for the products in a combined row's breakdown. */
function sheetNames(products: readonly Product[]): Map<string, string> {
  return new Map(products.map((product) => [product.id, productDisplayName(product)] as const));
}

function toSubstanceTotal(total: SubstanceDailyTotal, names: ReadonlyMap<string, string>): SubstanceTotal {
  return {
    substance: total.substance,
    tier: aggregateTier(total),
    total: total.combined
      ? { value: total.combined.amount, unit: total.combined.unit }
      : { value: null, unit: null },
    completeness: total.completeness,
    source_product_count: total.productCount,
    above_ul_note: total.aboveUlNote,
    display: total.display,
    sources: total.sources.map((source) => ({
      product_id: source.productId,
      product_name: names.get(source.productId) ?? source.productName,
      ingredient_name: source.ingredientName,
      amount: source.amount ?? { value: null, unit: null },
      amount_basis: source.amountBasis,
      note: source.note,
    })),
  };
}

function combinedRow(total: SubstanceTotal): SheetCombinedRow {
  const totalDisplay = total.display
    ?? (total.total.value !== null && total.total.unit !== null ? formatAmount(total.total.value, total.total.unit) : "—");
  return {
    substance: total.substance,
    displayName: substanceDisplayName(total.substance),
    tier: total.tier,
    totalDisplay,
    completeness: total.completeness,
    sourceProductCount: total.source_product_count,
    aboveUlNote: total.above_ul_note,
    sources: total.sources.map((source) => ({
      productName: source.product_name,
      ingredientName: source.ingredient_name,
      amountDisplay: sourceAmountDisplay(source.amount, source.amount_basis, source.note),
    })),
  };
}

function combinedTotals(input: SheetInput, index: RegistryIndex): SubstanceTotal[] {
  const names = sheetNames(input.products);
  return combinedAcrossProducts(input.products, input.regimens, index).map((total) => toSubstanceTotal(total, names));
}

// --- public builders --------------------------------------------------------

/**
 * Build the live Doctor Sheet model from the current list. Uses the registry to
 * order products (§4.1) and to combine substances across products (§5.3). For
 * a frozen, reproducible copy handed to a doctor, snapshot it with
 * `buildSheetSnapshot`.
 */
export function buildSheetModel(input: SheetInput, index: RegistryIndex = defaultRegistryIndex): SheetModel {
  const ordered = orderProducts(input.products.filter(p => p.active), index);
  const regimens = new Map(input.regimens.map((r) => [r.product_id, r] as const));

  const rows = ordered.map(({ product, placement }) =>
    productRow(product, placement.section, regimens.get(product.id) ?? null),
  );

  return {
    personName: input.personName ?? null,
    generatedAt: input.generatedAt,
    productCount: ordered.length,
    section1: rows.filter((r) => r.section === 1),
    section2: rows.filter((r) => r.section === 2),
    section3Detail: ordered.map(({ product }) => detailEntry(product, regimens.get(product.id) ?? null)),
    section4Combined: combinedTotals(input, index).map(combinedRow),
  };
}

/**
 * Freeze a sheet into a `sheet_snapshot` (§6). Products are stored in final
 * sheet order and the registry-sensitive combined rows are resolved now, so
 * the snapshot renders identically forever (validation rule 10).
 */
export function buildSheetSnapshot(
  input: SheetInput & { snapshotId: string },
  index: RegistryIndex = defaultRegistryIndex,
): SheetSnapshot {
  const ordered = orderProducts(input.products.filter(p => p.active), index);

  const payload: SheetSnapshotPayload = {
    person_name: input.personName ?? null,
    product_count: ordered.length,
    products: ordered.map((o) => o.product),
    regimens: [...input.regimens],
    substance_totals: combinedTotals(input, index),
  };

  return SheetSnapshot.parse({
    id: input.snapshotId,
    generated_at: input.generatedAt,
    payload,
  });
}

/**
 * Render a model purely from a frozen snapshot payload — no registry. Section 1
 * (Rx) and 2 (everything else) split by product kind in stored sheet order;
 * section 3 is the stored ingredient detail; section 4 comes verbatim from the
 * frozen combined rows. A snapshot frozen before rows carried their display
 * string held single-product totals too; only its multi-product and above-UL
 * rows are combined rows. This is what guarantees validation rule 10.
 */
export function modelFromSnapshot(snapshot: SheetSnapshot): SheetModel {
  const p = snapshot.payload;
  const regimens = new Map(p.regimens.map((r) => [r.product_id, r] as const));

  const rows = p.products.map((product) =>
    productRow(product, product.kind === "rx" ? 1 : 2, regimens.get(product.id) ?? null),
  );

  return {
    personName: p.person_name,
    generatedAt: snapshot.generated_at,
    productCount: p.product_count,
    section1: rows.filter((r) => r.section === 1),
    section2: rows.filter((r) => r.section === 2),
    section3Detail: p.products.map((product) => detailEntry(product, regimens.get(product.id) ?? null)),
    section4Combined: p.substance_totals
      .filter((total) => total.display !== null || total.source_product_count >= 2 || total.above_ul_note !== null)
      .map(combinedRow),
  };
}
