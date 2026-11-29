import type {
  AmountUnit,
  ConsumerMedicationBucket,
  Product,
  ProductKind,
  RegistryKind,
  ReleaseBucket,
  SubstanceRegistryEntry,
  TakenUnit,
} from "@/lib/schemas";
import { curatedRegistry } from "@/lib/registry";
import { formUnit, releaseApplies } from "@/lib/forms";
import { medCatalog, type MedCatalogEntry, type MedVariant } from "./catalog";
import { matchScore } from "./fuzzy";

/**
 * Consumer-bucket normalization for manual add (docs/PLAN.md §5.1).
 *
 * `normalizeQuery` is a pure function: a query string in, an ordered list of
 * consumer buckets out. It is the single place the §5.1 rules live, so both the
 * add-flow UI and its tests share one implementation:
 *
 *   - `metformin 500` yields exactly the standard tablet, the ER/XR tablet, the
 *     liquid, and the "Not sure which one" (unknown-release) option.
 *   - Brand names (Glucophage, …) are aliases: they match, but the results are
 *     always the *consumer* buckets, never the raw brand or a mechanism variant.
 *   - The "Not sure" option carries `release_bucket: "unknown"` and
 *     `user_needs_to_choose_release_profile: true` so downstream never assumes
 *     immediate-release (validation rule 6, §6).
 */

/** A parsed amount lifted out of the query, e.g. "500" / "500 mg". */
export interface ParsedStrength {
  value: number;
  unit: AmountUnit;
}

/** One row rendered by autocomplete. Maps 1:1 to a consumer bucket (§5.1). */
export interface MedSuggestion {
  /** Stable id for React keys and selection. */
  id: string;
  /** Lowercase generic this suggestion belongs to. */
  generic: string;
  /** What the user reads, e.g. "Metformin 500 mg tablet". */
  display_name: string;
  /** Secondary label, e.g. "Standard tablet" / "Add as unknown release profile". */
  form_label: string;
  release_bucket: ReleaseBucket;
  /** True only for the synthetic "Not sure which one" row. */
  user_needs_to_choose_release_profile: boolean;
  /** Dosage form ("tablet", "oral solution", …); null for the unknown option. */
  form: string | null;
  /** Strength lifted from the query, when the form shows one. */
  strength: ParsedStrength | null;
  kind: MedCatalogEntry["kind"];
  /** The brand alias that triggered the match, if the query used one. */
  matched_alias: string | null;
  /** Short "why it matters" hint, shown only for unknown/ER release (§5.5). */
  hint: string | null;
  confidence: number;
  /** Distinguishes the escape-hatch row from a concrete release variant. */
  is_unknown_option: boolean;
  /**
   * "catalog": a consumer bucket with known release variants (§5.1).
   * "registry": a known substance with no catalog variants; the add flow
   * records its name, type and (for supplements) its ingredient, and asks
   * for form and release like manual entry.
   */
  source: "catalog" | "registry";
  /** The registry substance this row names (registry rows only). */
  registry_name: string | null;
  registry_kind: RegistryKind | null;
}

const STRENGTH_RE =
  /\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|iu|ml|meq)?\b/iu;

const UNIT_NORMALIZE: Record<string, AmountUnit> = {
  mg: "mg",
  mcg: "mcg",
  g: "g",
  iu: "IU",
  ml: "mL",
  meq: "mEq",
};

/**
 * Split a raw query into a name fragment and an optional strength. "metformin
 * 500" → { name: "metformin", strength: { value: 500, unit: "mg" } }. A bare
 * number defaults to mg (the dominant tablet unit); an explicit unit wins.
 */
export function parseQuery(query: string): {
  name: string;
  strength: ParsedStrength | null;
} {
  const trimmed = query.trim();
  const match = STRENGTH_RE.exec(trimmed);
  if (!match) {
    return { name: trimmed.toLowerCase(), strength: null };
  }
  const value = Number(match[1]);
  const unit = match[2] ? UNIT_NORMALIZE[match[2].toLowerCase()] ?? "mg" : "mg";
  const name = (trimmed.slice(0, match.index) + trimmed.slice(match.index + match[0].length))
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
  return { name, strength: { value, unit } };
}

/** Release words people type, mapped to the bucket they ask for. */
const RELEASE_WORDS: Array<[RegExp, ReleaseBucket]> = [
  [/\b(er|xr|xl|sr|cr|la|24 ?hr?|extended[- ]release|extended)\b/iu, "extended_release"],
  [/\b(dr|ec|delayed[- ]release|delayed|enteric[- ]coated)\b/iu, "delayed_release"],
];

export interface ParsedSearch {
  name: string;
  strength: ParsedStrength | null;
  /** Whether the strength's unit was typed, rather than defaulted to mg. */
  unitTyped: boolean;
  /** A release profile the query asks for ("metformin er"), if any. */
  releaseHint: ReleaseBucket | null;
}

/**
 * `parseQuery` plus what the search uses for ranking: release words are pulled
 * out of the name and reported as a hint, and whether the unit was typed.
 */
export function parseSearch(query: string): ParsedSearch {
  const { name: rawName, strength } = parseQuery(query);
  let name = rawName;
  let releaseHint: ReleaseBucket | null = null;
  for (const [pattern, release] of RELEASE_WORDS) {
    if (pattern.test(name)) {
      releaseHint ??= release;
      name = name.replace(pattern, " ");
    }
  }
  name = name.replace(/\s+/gu, " ").trim();
  const unitTyped = strength !== null && /\d\s*(mg|mcg|g|iu|ml|meq)\b/iu.test(query);
  return { name, strength, unitTyped, releaseHint };
}

/** Does `name` match this catalog entry, and if so via which alias? */
function matchEntry(
  name: string,
  entry: MedCatalogEntry,
): { score: 0 | 1 | null; alias: string | null } {
  let best: { score: 0 | 1 | null; alias: string | null } = { score: matchScore(name, entry.generic), alias: null };
  if (best.score === 0) return best;
  for (const alias of entry.aliases) {
    const score = matchScore(name, alias);
    if (score !== null && (best.score === null || score < best.score)) best = { score, alias };
  }
  return best;
}

const REGISTRY_SEARCHABLE: ReadonlySet<RegistryKind> = new Set<RegistryKind>([
  "rx_active",
  "otc_drug_active",
  "nutrient",
  "botanical",
  "other",
]);

const REGISTRY_KIND_TO_PRODUCT: Record<RegistryKind, ProductKind> = {
  rx_active: "rx",
  otc_drug_active: "otc_drug",
  nutrient: "supplement",
  botanical: "supplement",
  other: "supplement",
  excipient: "supplement",
};

const REGISTRY_KIND_LABEL: Record<RegistryKind, string> = {
  rx_active: "Prescription medication",
  otc_drug_active: "Over-the-counter medication",
  nutrient: "Vitamin or mineral",
  botanical: "Herbal supplement",
  other: "Supplement",
  excipient: "Inactive ingredient",
};

/** Most catalog medications shown for one query (each lists its variants). */
const MAX_CATALOG_ENTRIES = 5;

/** Most registry rows shown for one query, so the list stays scannable. */
const MAX_REGISTRY_ROWS = 6;

/** "vitamin d3" → "Vitamin D3"; "st johns wort" → "St Johns Wort". */
export function titleCase(value: string): string {
  return value.replace(/\b([a-z])([a-z0-9]*)/gu, (_, first: string, rest: string) =>
    /^(mg|mcg|iu)$/u.test(first + rest) ? first + rest : first.toUpperCase() + rest);
}

function registryMatch(name: string, entry: SubstanceRegistryEntry): { score: 0 | 1; key: string; alias: boolean } | null {
  let best: { score: 0 | 1; key: string; alias: boolean } | null = null;
  for (const [key, alias] of [[entry.normalized_name, false] as const, ...entry.aliases.map(a => [a, true] as const)]) {
    const score = matchScore(name, key);
    if (score === null) continue;
    // Prefer the key the person typed most of: "vitamin d3" over "vitamin d".
    if (!best || score < best.score || (score === best.score && name.startsWith(key) && key.length > best.key.length)) {
      best = { score, key, alias };
    }
  }
  return best;
}

/** Build the display name for a concrete release variant. */
function variantDisplayName(
  entry: MedCatalogEntry,
  variant: MedVariant,
  strength: ParsedStrength | null,
): string {
  const parts: string[] = [entry.display];
  if (variant.release_word) parts.push(variant.release_word);
  if (variant.uses_strength && strength) {
    parts.push(`${strength.value} ${strength.unit}`);
  }
  parts.push(variant.form);
  return parts.join(" ");
}

/**
 * The typed strength as RxTerms lists it for this variant, or null when the
 * variant is not sold in it. A "2.5" typed after "minoxidil" belongs on the
 * 2.5 mg tablet, not on a 2% topical foam; "synthroid 50" with no unit reads
 * as the 50 mcg the catalog has. Hand-authored entries without a product list
 * keep the typed strength.
 */
function catalogStrength(entry: MedCatalogEntry, variant: MedVariant, strength: ParsedStrength | null, unitTyped: boolean): ParsedStrength | null {
  if (!strength || !variant.uses_strength) return null;
  if (!entry.products) return strength;
  const forms = variant.form.split(" or ");
  const units = new Set<string>();
  for (const product of entry.products) {
    if (product.release_bucket !== variant.release_bucket || !forms.includes(product.form)) continue;
    const match = STRENGTH_TEXT_RE.exec(product.strength);
    if (match && Number(match[1]!.replace(/,/gu, "")) === strength.value) units.add(match[2]!);
  }
  if (unitTyped) return units.has(strength.unit) ? strength : null;
  if (units.has(strength.unit)) return strength;
  return units.size === 1 ? { value: strength.value, unit: [...units][0] as ParsedStrength["unit"] } : null;
}

function hintForVariant(variant: MedVariant): string | null {
  if (variant.release_bucket === "extended_release") {
    return "Confirm the exact release type and directions on the product label or with a pharmacist.";
  }
  return null;
}

/** The key a release/form choice is made by: "standard" or "standard|pen". */
export function variantKey(variant: Pick<MedVariant, "release_bucket" | "form">): string {
  return `${variant.release_bucket}|${variant.form}`;
}

/**
 * The catalog variant a choice names. A bare release bucket ("standard")
 * resolves to the first variant in that bucket; a variant key picks exactly.
 */
function resolvedVariant(
  suggestion: MedSuggestion,
  choice: string,
  catalog: MedCatalogEntry[],
): { entry: MedCatalogEntry; variant: MedVariant } | null {
  const entry = catalog.find((candidate) => candidate.generic === suggestion.generic);
  const variant = entry?.variants.find(
    (candidate) => variantKey(candidate) === choice || candidate.release_bucket === choice,
  );
  if (entry && variant) return { entry, variant };
  return null;
}

/** A marketed strength offered as a one-tap answer to the strength question. */
export interface StrengthChoice {
  /** "5 mg tablet", "5 mg/5 mL oral solution". */
  label: string;
  form: string;
  value: number;
  unit: "mg" | "mcg" | "g" | "mEq";
  /** 1 for a tablet, capsule, pen or patch; the mL quantity for a concentration. */
  per_quantity: number;
  /** The product unit the amount is in: tablet, mL, pen, patch, puff, … */
  per_unit: TakenUnit;
}

/**
 * RxTerms strength texts that read as one amount of one product unit:
 * "5 mg" (per tablet, pen, patch…), "5 mg/5 mL" (a concentration),
 * "2.5 mg in 0.5 mL" (a filled device), "21 mg/24 hr" (a patch),
 * "50 mcg/puff" or "10 mg/spray" (one actuation).
 */
const STRENGTH_TEXT_RE = /^([\d,]*\.?\d+) (mg|mcg|g|mEq)(?:\/(\d*\.?\d*) ?mL| in ([\d.]+) mL|\/\d+ hr|\/(?:puff|spray|actuat))?$/u;

/**
 * The strengths a catalog medication is sold in for one release profile and,
 * when given, one form, so the person can tap the one printed on their label
 * (docs/CLINICAL_DATA.md: the tap is their per-unit assertion; nothing is
 * preselected). Strengths that do not read as a single amount are left out.
 */
export function strengthChoices(
  generic: string,
  release: ReleaseBucket,
  catalog: MedCatalogEntry[] = medCatalog,
  form: string | null = null,
): StrengthChoice[] {
  const entry = catalog.find((candidate) => candidate.generic === generic);
  const choices: StrengthChoice[] = [];
  const forms = form?.split(" or ") ?? null;
  for (const product of entry?.products ?? []) {
    if (product.release_bucket !== release) continue;
    if (forms && !forms.includes(product.form)) continue;
    const match = STRENGTH_TEXT_RE.exec(product.strength);
    if (!match) continue;
    const per_unit = formUnit(product.form);
    if (!per_unit) continue;
    // "5 mg/mL" and "2.5 mg in 0.5 mL" are both amounts in a measure of liquid;
    // a device ("140 mg in 1 mL pen") is one unit however much it holds.
    const concentration = match[3] !== undefined || (match[4] !== undefined && per_unit === "mL");
    if ((per_unit === "mL") !== concentration) continue;
    choices.push({
      label: `${product.strength} ${product.form}`,
      form: product.form,
      value: Number(match[1]!.replace(/,/gu, "")),
      unit: match[2] as StrengthChoice["unit"],
      per_quantity: concentration ? Number(match[3] || match[4] || 1) : 1,
      per_unit,
    });
  }
  return choices;
}

/**
 * The catalog row an existing record was picked from, by its bucket display
 * name ("Metformin ER/XR tablet", or "Magnesium glycinate capsule" narrowed
 * from "tablet or capsule"), so an edit offers the same one-tap strengths.
 * Null for hand-typed, registry and extraction records.
 */
export function catalogSuggestionFor(
  product: Pick<Product, "label_name" | "consumer_medication_bucket" | "form" | "source">,
  catalog: MedCatalogEntry[] = medCatalog,
): MedSuggestion | null {
  if (product.source !== "manual") return null;
  const names = new Set([product.label_name, product.consumer_medication_bucket.display_name].map((name) => name.trim().toLowerCase()));
  for (const entry of catalog) {
    for (const variant of entry.variants) {
      const forms = variant.form.includes(" or ") ? [variant.form, ...variant.form.split(" or ")] : [variant.form];
      const match = forms.some((form) => names.has(variantDisplayName(entry, { ...variant, form }, null).toLowerCase()));
      if (!match) continue;
      return {
        id: `${entry.generic}:${variant.release_bucket}:${variant.form}`,
        generic: entry.generic,
        display_name: product.label_name,
        form_label: variant.form_label,
        release_bucket: variant.release_bucket,
        user_needs_to_choose_release_profile: false,
        form: product.form ?? variant.form,
        strength: null,
        kind: entry.kind,
        matched_alias: null,
        hint: null,
        confidence: 1,
        is_unknown_option: false,
        source: "catalog",
        registry_name: null,
        registry_kind: null,
      };
    }
  }
  return null;
}

/**
 * The picked catalog row without the number typed in the search. That number
 * might be the dose rather than the per-unit strength (two 5 mg tablets typed
 * as "10"), so the name never carries it; the strength question asks instead.
 */
export function withoutSearchStrength(
  suggestion: MedSuggestion,
  catalog: MedCatalogEntry[] = medCatalog,
): MedSuggestion {
  if (suggestion.source !== "catalog" || suggestion.is_unknown_option || !suggestion.strength) return suggestion;
  const match = resolvedVariant(suggestion, suggestion.release_bucket, catalog);
  if (!match) return suggestion;
  return { ...suggestion, strength: null, display_name: variantDisplayName(match.entry, match.variant, null) };
}

export interface ReleaseChoice {
  label: string;
  release: ReleaseBucket;
  /** The variant this choice resolves to ("standard|pen"), or "unknown". */
  key: string;
}

/**
 * What the "Not sure which one" question offers: every catalog variant (by
 * release and form) plus "Not sure". Ends with "Not sure" only when the entry
 * has oral forms the release question applies to; a list of injection forms
 * needs no unknown-release option.
 */
export function releaseChoicesForSuggestion(
  suggestion: MedSuggestion,
  catalog: MedCatalogEntry[] = medCatalog,
): ReleaseChoice[] {
  const entry = catalog.find((candidate) => candidate.generic === suggestion.generic);
  const variants = entry?.variants ?? [];
  const choices = variants.map((variant) => ({
    label:
      variant.release_bucket === "extended_release"
        ? "ER/XR/24HR"
        : variant.form_label,
    release: variant.release_bucket,
    key: variantKey(variant),
  }));
  const oral = variants.some((variant) => releaseApplies({ kind: "rx", form: variant.form }));
  return oral ? [...choices, { label: "Not sure", release: "unknown", key: "unknown" }] : choices;
}

export function resolveSuggestion(
  suggestion: MedSuggestion,
  chosenRelease?: string,
  catalog: MedCatalogEntry[] = medCatalog,
): MedSuggestion {
  const release = chosenRelease ?? suggestion.release_bucket;
  if (!suggestion.is_unknown_option || release === "unknown") return suggestion;

  const match = resolvedVariant(suggestion, release, catalog);
  if (!match) return suggestion;
  const { entry, variant } = match;
  return {
    ...suggestion,
    id: `${suggestion.generic}:${variant.release_bucket}:${variant.form}`,
    display_name: variantDisplayName(entry, variant, suggestion.strength),
    form_label: variant.form_label,
    release_bucket: variant.release_bucket,
    user_needs_to_choose_release_profile: false,
    form: variant.form,
    strength: variant.uses_strength ? suggestion.strength : null,
    hint: hintForVariant(variant),
    is_unknown_option: false,
  };
}

/**
 * Normalize a query into the consumer buckets shown by autocomplete (§5.1).
 * The catalog is injectable so tests and the UI can share, or override, the
 * seed. Returns an empty list for an empty query.
 */
export function normalizeQuery(
  query: string,
  catalog: MedCatalogEntry[] = medCatalog,
  registry: readonly SubstanceRegistryEntry[] = curatedRegistry,
): MedSuggestion[] {
  const { name, strength, releaseHint, unitTyped } = parseSearch(query);
  if (name.length === 0) return [];

  const exact: MedSuggestion[] = [];
  const near: MedSuggestion[] = [];
  // Matched medications per list; the catalog is ordered most common first.
  const matched = [0, 0];
  for (const entry of catalog) {
    const { score, alias } = matchEntry(name, entry);
    if (score === null || matched[score]! >= MAX_CATALOG_ENTRIES) continue;
    matched[score]!++;
    const rows = score === 0 ? exact : near;

    // A typed release word ("metformin er") puts that variant first.
    const variants = releaseHint
      ? [...entry.variants].sort((a, b) =>
          Number(b.release_bucket === releaseHint) - Number(a.release_bucket === releaseHint))
      : entry.variants;
    for (const variant of variants) {
      const listed = catalogStrength(entry, variant, strength, unitTyped);
      rows.push({
        id: `${entry.generic}:${variant.release_bucket}:${variant.form}`,
        generic: entry.generic,
        display_name: variantDisplayName(entry, variant, listed),
        form_label: variant.form_label,
        release_bucket: variant.release_bucket,
        user_needs_to_choose_release_profile: false,
        form: variant.form,
        strength: listed,
        kind: entry.kind,
        matched_alias: alias,
        hint: [alias ? `Brand name: ${titleCase(alias)}.` : null, hintForVariant(variant)].filter(Boolean).join(" ") || null,
        confidence: score === 0 ? 0.95 : 0.8,
        is_unknown_option: false,
        source: "catalog",
        registry_name: null,
        registry_kind: null,
      });
    }

    // The escape hatch: preserve uncertainty rather than guess a release
    // profile (§5.1). release_bucket "unknown" forces the confirmation sheet to
    // ask which catalog-supported form or release appears on the label
    // (validation rule 6, §6). A single non-oral form has nothing to ask.
    const oral = entry.variants.some((variant) => releaseApplies({ kind: entry.kind, form: variant.form }));
    if (!oral && entry.variants.length < 2) continue;
    rows.push({
      id: `${entry.generic}:unknown`,
      generic: entry.generic,
      display_name: "Not sure which one",
      form_label: "",
      release_bucket: "unknown",
      user_needs_to_choose_release_profile: true,
      form: null,
      strength,
      kind: entry.kind,
      matched_alias: alias,
      hint: null,
      confidence: 1,
      is_unknown_option: true,
      source: "catalog",
      registry_name: null,
      registry_kind: null,
    });
  }

  // Known substances without catalog variants: one row each, after the
  // catalog buckets. Catalog generics are not repeated.
  const covered = new Set(catalog.map((entry) => entry.generic));
  const registryRows: Array<{ row: MedSuggestion; score: 0 | 1 }> = [];
  for (const entry of registry) {
    if (!REGISTRY_SEARCHABLE.has(entry.kind) || covered.has(entry.normalized_name)) continue;
    const match = registryMatch(name, entry);
    if (!match) continue;
    const isDrug = entry.kind === "rx_active" || entry.kind === "otc_drug_active";
    // Drugs read by generic name (a typed brand is noted underneath, §5.1);
    // supplements read as typed ("Vitamin D3", "Fish Oil").
    const display = isDrug || !match.alias ? titleCase(entry.normalized_name) : titleCase(match.key);
    registryRows.push({ score: match.score, row: {
      id: `registry:${entry.normalized_name}`,
      generic: entry.normalized_name,
      display_name: display,
      form_label: REGISTRY_KIND_LABEL[entry.kind],
      release_bucket: "unknown",
      user_needs_to_choose_release_profile: false,
      form: null,
      strength,
      kind: REGISTRY_KIND_TO_PRODUCT[entry.kind],
      matched_alias: isDrug && match.alias ? match.key : null,
      hint: isDrug && match.alias ? `Brand name: ${titleCase(match.key)}` : null,
      confidence: match.score === 0 ? 0.9 : 0.75,
      is_unknown_option: false,
      source: "registry",
      registry_name: entry.normalized_name,
      registry_kind: entry.kind,
    } });
  }
  registryRows.sort((a, b) => a.score - b.score);
  const registryOut = registryRows.slice(0, MAX_REGISTRY_ROWS).map(({ row }) => row);

  const exactRegistry = registryOut.filter((row) => row.confidence >= 0.9);
  if (exact.length || exactRegistry.length) return [...exact, ...exactRegistry];
  // Typo matches only when nothing matches as typed: names one letter apart
  // can be different substances ("vitamin d" is not "vitamin a").
  const NEAR_HINT = "Closest match to what you typed. Check the spelling on your label.";
  return [...near, ...registryOut].map((row) => ({
    ...row,
    hint: row.is_unknown_option
      ? row.hint
      : [row.source === "registry" && row.matched_alias ? `Brand name: ${titleCase(row.matched_alias)}.` : null, NEAR_HINT]
          .filter(Boolean)
          .join(" "),
  }));
}

/**
 * Turn a chosen suggestion into the persisted `ConsumerMedicationBucket` (§6).
 * `chosenRelease` resolves the unknown option only when it matches a catalog
 * variant offered on the confirmation sheet. Unknown or unsupported choices
 * preserve the needs-to-choose flag so the schema's rule-6 invariant holds.
 */
export function toConsumerBucket(
  suggestion: MedSuggestion,
  chosenRelease?: string,
): ConsumerMedicationBucket {
  const resolved = resolveSuggestion(suggestion, chosenRelease);
  const release = resolved.release_bucket;
  const needsChoice = release === "unknown";
  return {
    display_name: needsChoice
      ? `${capitalize(suggestion.generic)}${suggestion.strength ? ` ${suggestion.strength.value} ${suggestion.strength.unit}` : ""} (release profile not set)`
      : resolved.display_name,
    release_bucket: release,
    user_needs_to_choose_release_profile: needsChoice,
    hint: resolved.hint,
    confidence: resolved.confidence,
  };
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value[0]!.toUpperCase() + value.slice(1);
}
