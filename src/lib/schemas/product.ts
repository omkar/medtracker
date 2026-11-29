import { z } from "zod";
import {
  NormalizationStatus,
  ProductKind,
  ProductSource,
  ReleaseBucket,
} from "./enums";
import { Amount, Confidence, Id } from "./common";
import { IngredientNode } from "./ingredient";

/**
 * `product` and its three-layer identity model (§6).
 *
 * The layers are deliberately separate so consumer display, clinical substance
 * facts, and RxNorm/NDC normalization can each evolve behind their own
 * interface (§7.4).
 */

/** Layer 1 — what the user sees. Consumer buckets, never raw RxNorm (§5.1). */
export const ConsumerMedicationBucket = z.object({
  display_name: z.string().min(1),
  release_bucket: ReleaseBucket,
  /** Set when the release profile is ambiguous and the user must choose (§5.1). */
  user_needs_to_choose_release_profile: z.boolean().default(false),
  /** Short "why it matters" hint, shown only for unknown/ER release (§5.5). */
  hint: z.string().nullable().default(null),
  confidence: Confidence,
});
export type ConsumerMedicationBucket = z.infer<typeof ConsumerMedicationBucket>;

/** Layer 2 — clinical substance facts. Null for multi-ingredient products. */
export const ClinicalSubstance = z.object({
  ingredient: z.string().min(1),
  precise_ingredient: z.string().min(1).nullable().default(null),
  strength: z.object({
    amount: Amount,
    /** e.g. "base" vs "salt" — the basis a strength is expressed on. */
    basis: z.string().min(1).nullable().default(null),
  }),
});
export type ClinicalSubstance = z.infer<typeof ClinicalSubstance>;

/** Layer 3 — exact drug product candidate (RxNorm/NDC normalization, §7.4). */
export const ExactDrugProductCandidate = z.object({
  rxnorm_cui: z.string().min(1).nullable().default(null),
  rxnorm_candidate: z.string().min(1).nullable().default(null),
  ndc: z.string().min(1).nullable().default(null),
  brand: z.string().min(1).nullable().default(null),
  release_specifics: z.string().min(1).nullable().default(null),
  normalization_status: NormalizationStatus,
  source: z.string().min(1),
});
export type ExactDrugProductCandidate = z.infer<typeof ExactDrugProductCandidate>;

/**
 * Product-native units a person counts when they take something. Shared by
 * the usage question, the label strength denominator and the serving basis.
 */
export const TAKEN_UNIT_VALUES = [
  "tablet", "caplet", "capsule", "softgel", "gummy", "lozenge", "mL", "drop", "spray", "puff",
  "patch", "pen", "syringe", "cartridge", "injection", "suppository", "scoop",
] as const;
export const TakenUnit = z.enum(TAKEN_UNIT_VALUES);
export type TakenUnit = z.infer<typeof TakenUnit>;

/** Explicit label strength, independent of ingredient serving amounts and base/salt basis. */
export const STRENGTH_UNIT_VALUES = ["mg", "mcg", "g", "IU", "mL", "mEq", "billion_cfu"] as const;
export const ProductStrength = z.object({
  amount: Amount.extend({ unit: z.enum(STRENGTH_UNIT_VALUES).nullable() }),
  per_quantity: z.number().finite().positive().nullable(),
  per_unit: TakenUnit.nullable(),
  confirmed: z.boolean().default(false),
});
export type ProductStrength = z.infer<typeof ProductStrength>;

/**
 * The serving the label's ingredient amounts refer to ("Serving size: 2
 * capsules"). Entered by the person from the Supplement Facts panel; never
 * derived from the form. Null for old records and for products whose
 * ingredient amounts are not per serving.
 */
export const ServingBasis = z.object({
  quantity: z.number().finite().positive().nullable(),
  unit: z.string().trim().min(1).nullable(),
});
export type ServingBasis = z.infer<typeof ServingBasis>;

/**
 * The published label a product was filled in from, so the person can open it
 * again from their list. Only set by the label lookup; a hand-typed product has
 * none, and one is never guessed for it.
 */
export const LabelReference = z.object({
  /** NIH Dietary Supplement Label Database. */
  database: z.literal("dsld"),
  id: z.string().regex(/^\d+$/u),
  /** The date the database entered this version of the label (ISO date). */
  entry_date: z.string().min(1).nullable().default(null),
});
export type LabelReference = z.infer<typeof LabelReference>;

/**
 * How a product filled in from a published label was checked against the
 * bottle the person actually has. A database label is one version of a
 * product: the same name is reprinted with different amounts over the years,
 * so picking a label by name proves nothing about the bottle. Null means not
 * checked, and the list and the sheet say so.
 *
 *  - `barcode`: the barcode on the bottle is the one the database holds for
 *    this label.
 *  - `photo`: the person's photo of the facts panel was read and compared
 *    line by line, and they settled every difference.
 *  - `by_eye`: the person compared the label with the bottle themselves and
 *    said so, as a deliberate step of its own. Saving never sets it.
 */
export const BOTTLE_CHECK_METHOD_VALUES = ["barcode", "photo", "by_eye"] as const;
export const BottleCheck = z.object({
  method: z.enum(BOTTLE_CHECK_METHOD_VALUES),
  /** When the check was made (ISO date-time), when known. */
  checked_at: z.string().min(1).nullable().default(null),
});
export type BottleCheck = z.infer<typeof BottleCheck>;

export const Product = z
  .object({
    id: Id,
    label_name: z.string().min(1),
    kind: ProductKind,
    form: z.string().trim().min(1).nullable().default(null),
    strength_text: z.string().trim().min(1).nullable().default(null),
    strength: ProductStrength.nullable().default(null),
    serving: ServingBasis.nullable().default(null),
    active: z.boolean().default(true),
    facts_confirmed: z.boolean().default(false),
    brand: z.string().min(1).nullable().default(null),
    source: ProductSource,
    label_reference: LabelReference.nullable().default(null),
    /** Set only for a product with a `label_reference`; null = not checked. */
    bottle_check: BottleCheck.nullable().default(null),
    consumer_medication_bucket: ConsumerMedicationBucket,
    /** Null for multivitamins/multis with no single clinical substance. */
    clinical_substance: ClinicalSubstance.nullable().default(null),
    exact_drug_product_candidate: ExactDrugProductCandidate.nullable().default(null),
    /** Per-product ingredient tree roots (§6). Every product on the sheet. */
    ingredients: IngredientNode.array().default([]),
  })
  .superRefine((product, ctx) => {
    // Validation rule 6 support: an unknown release profile must surface the
    // choice rather than silently assuming immediate-release (§5.1, §6 rule 6).
    if (
      product.consumer_medication_bucket.release_bucket === "unknown" &&
      !product.consumer_medication_bucket.user_needs_to_choose_release_profile
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["consumer_medication_bucket", "user_needs_to_choose_release_profile"],
        message:
          "An unknown release profile must set user_needs_to_choose_release_profile (validation rule 6, §6).",
      });
    }
  });
export type Product = z.infer<typeof Product>;
