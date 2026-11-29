import type { AmountUnit, ProductKind, ReleaseBucket } from "@/lib/schemas";
import { curatedRegistry } from "@/lib/registry";
import { formLabel } from "@/lib/forms";
import { rxtermsRows } from "./rxtermsCatalog.generated";

/**
 * Consumer-bucket medication catalog (docs/PLAN.md §5.1).
 *
 * Powers manual-add autocomplete: a small hand-authored seed, then about 2,000
 * single-ingredient medications generated from NLM RxTerms
 * (`rxtermsCatalog.generated.ts`, rebuilt by `scripts/import-rxterms.mjs`).
 * It maps a generic drug to the handful of *consumer* release buckets a person
 * actually chooses between — never raw RxNorm strings, never osmotic/mechanism
 * variants (those live only in `exact_drug_product_candidate`, §5.1). Brand
 * names are carried as `aliases` and surface only when the query contains them.
 *
 * The hand-authored entries cover the §5.1 canonical cases and win over the
 * generated ones. Non-oral products (injection pens, patches, inhalers, eye
 * drops, …) are "as labeled" variants under the standard bucket with their own
 * consumer form word; the release question is never asked of them. No PHI (§8).
 */

/** One selectable release form of a medication, shown as a consumer bucket. */
export interface MedVariant {
  /** The consumer release bucket this variant maps to (§6 `release_bucket`). */
  release_bucket: ReleaseBucket;
  /** Product-native dosage form: "tablet", "oral solution", "capsule". */
  form: string;
  /** Short human label shown beside the bucket, e.g. "Standard tablet". */
  form_label: string;
  /**
   * Release word spliced into the display name (e.g. "ER/XR"), or null when the
   * name carries no release qualifier (standard tablet, liquid).
   */
  release_word: string | null;
  /** Whether the display name includes the parsed strength (tablets do; liquids don't). */
  uses_strength: boolean;
}

export interface MedCatalogEntry {
  /** Lowercase generic name — the primary match key. */
  generic: string;
  /** Display-cased generic used to build bucket names, e.g. "Metformin". */
  display: string;
  /**
   * Brand / trade names. Surfaced only when the query contains them (§5.1); a
   * match via an alias still shows the *consumer* buckets, never the raw brand.
   */
  aliases: string[];
  kind: ProductKind;
  /** Unit the tablet/capsule strengths are expressed in. */
  strength_unit: AmountUnit;
  /** The consumer release buckets available for this drug, in display order. */
  variants: MedVariant[];
  /**
   * Every strength RxTerms lists for this drug, per release and form. Offered
   * as one-tap answers to the per-unit strength question, never applied.
   */
  products?: CatalogProduct[];
}

/** One marketed strength, e.g. a 10 mg capsule or a 5 mg/5 mL solution. */
export interface CatalogProduct {
  release_bucket: ReleaseBucket;
  form: string;
  /** Strength as RxTerms writes it: "10 mg", "1,000 mg", "5 mg/5 mL". */
  strength: string;
}

const TABLET_STANDARD: MedVariant = {
  release_bucket: "standard",
  form: "tablet",
  form_label: "Standard tablet",
  release_word: null,
  uses_strength: true,
};

const TABLET_ER: MedVariant = {
  release_bucket: "extended_release",
  form: "tablet",
  form_label: "Extended-release tablet",
  release_word: "ER/XR",
  uses_strength: true,
};

const ORAL_SOLUTION: MedVariant = {
  release_bucket: "liquid",
  form: "oral solution",
  form_label: "Liquid",
  release_word: null,
  uses_strength: false,
};

const CAPSULE_STANDARD: MedVariant = {
  release_bucket: "standard",
  form: "capsule",
  form_label: "Standard capsule",
  release_word: null,
  uses_strength: true,
};

/**
 * The hand-authored seed. `metformin` is the §5.1 worked example and must yield
 * exactly the three release variants below (+ the synthetic "Not sure" option
 * appended by the normalizer).
 */
export const curatedCatalog: MedCatalogEntry[] = [
  {
    generic: "metformin",
    display: "Metformin",
    // Osmotic/mechanism brands (Glumetza/Fortamet) are aliases, not buckets.
    aliases: ["glucophage", "fortamet", "glumetza", "riomet"],
    kind: "rx",
    strength_unit: "mg",
    variants: [TABLET_STANDARD, TABLET_ER, ORAL_SOLUTION],
  },
  {
    generic: "lisinopril",
    display: "Lisinopril",
    aliases: ["prinivil", "zestril", "qbrelis"],
    kind: "rx",
    strength_unit: "mg",
    variants: [TABLET_STANDARD, ORAL_SOLUTION],
  },
  {
    generic: "atorvastatin",
    display: "Atorvastatin",
    aliases: ["lipitor"],
    kind: "rx",
    strength_unit: "mg",
    variants: [TABLET_STANDARD],
  },
  {
    generic: "omeprazole",
    display: "Omeprazole",
    aliases: ["prilosec"],
    kind: "otc_drug",
    strength_unit: "mg",
    variants: [
      {
        release_bucket: "delayed_release",
        form: "capsule",
        form_label: "Delayed-release capsule",
        release_word: "DR",
        uses_strength: true,
      },
    ],
  },
  {
    generic: "gabapentin",
    display: "Gabapentin",
    aliases: ["neurontin"],
    kind: "rx",
    strength_unit: "mg",
    variants: [CAPSULE_STANDARD, TABLET_ER, ORAL_SOLUTION],
  },
];

/**
 * One generated RxTerms row (scripts/import-rxterms.mjs): generic, brand
 * aliases, kind, strength unit, and [release bucket, form] per variant.
 */
export type RxTermsRow = [
  generic: string,
  aliases: string[],
  kind: ProductKind,
  strength_unit: AmountUnit,
  variants: Array<[ReleaseBucket, string]>,
  products: Array<[ReleaseBucket, string, string]>,
];

const RELEASE_LABEL: Partial<Record<ReleaseBucket, { label: string; word: string | null }>> = {
  standard: { label: "Standard", word: null },
  extended_release: { label: "Extended-release", word: "ER/XR" },
  delayed_release: { label: "Delayed-release", word: "DR" },
};

function rxtermsVariant([release_bucket, form]: [ReleaseBucket, string]): MedVariant {
  if (release_bucket === "liquid") {
    return { release_bucket, form, form_label: "Liquid", release_word: null, uses_strength: false };
  }
  const release = RELEASE_LABEL[release_bucket] ?? { label: "Standard", word: null };
  const pill = /^(tablet|capsule|tablet or capsule)$/u.test(form);
  return {
    release_bucket,
    form,
    form_label: pill ? `${release.label} ${form}` : formLabel(form),
    release_word: release.word,
    uses_strength: true,
  };
}

const REGISTRY_PRODUCT_KIND = new Map<string, ProductKind>(
  curatedRegistry.map((entry) => [
    entry.normalized_name,
    entry.kind === "rx_active" ? "rx" : entry.kind === "otc_drug_active" ? "otc_drug" : "supplement",
  ]),
);

/**
 * The RxTerms-backed catalog (docs/PLAN.md §7.4), most-listed drugs first.
 * The curated registry's classification wins over the generated kind.
 */
export const rxtermsCatalog: MedCatalogEntry[] = rxtermsRows.map(
  ([generic, aliases, kind, strength_unit, variants, products]) => ({
    generic,
    display: generic[0]!.toUpperCase() + generic.slice(1),
    aliases,
    kind: REGISTRY_PRODUCT_KIND.get(generic) ?? kind,
    strength_unit,
    variants: variants.map(rxtermsVariant),
    products: products.map(([release_bucket, form, strength]) => ({ release_bucket, form, strength })),
  }),
);

/** What search uses: the hand-authored entries, then RxTerms for the rest. */
export const medCatalog: MedCatalogEntry[] = [
  // Curated entries keep their own variants but take RxTerms strengths.
  ...curatedCatalog.map((curated) => ({
    ...curated,
    products: rxtermsCatalog.find((entry) => entry.generic === curated.generic)?.products,
  })),
  ...rxtermsCatalog.filter(
    (entry) => !curatedCatalog.some((curated) => curated.generic === entry.generic),
  ),
];
