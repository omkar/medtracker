import { z } from "zod";

/**
 * Enums for the medtracker domain model (docs/PLAN.md §6).
 *
 * These are the single source of truth shared across client and server. Every
 * enum is a Zod schema plus a derived TS union so both runtime validation and
 * compile-time types come from one declaration.
 *
 * NOTE ON `QuantityStatus`: §6 states this enum is "carried from the Codex draft
 * verbatim" with "11 values incl. `included_in_parent_total_not_declared`". The
 * Codex draft is not present in this repo, so the concrete value list below is
 * the derived-but-defensible set that (a) has exactly 11 members, (b) includes
 * the one member §6 names explicitly, and (c) is consistent with the amount
 * language used in §5.3 (`declared_exact`, `not_declared`, and "≥ X" minimums).
 * If the original draft surfaces with a different list, reconcile here first
 * (schema changes update the plan first — CLAUDE.md).
 */

/**
 * How the amount of an ingredient is known relative to its label declaration.
 * Exactly 11 values (§6). `included_in_parent_total_not_declared` is the blend
 * child status: the child's amount is folded into the parent blend total and is
 * never declared or inferred individually (validation rules 1–2, §6).
 */
export const QUANTITY_STATUS_VALUES = [
  "declared_exact",
  "declared_range",
  "declared_minimum",
  "declared_maximum",
  "proprietary_blend_total",
  "included_in_parent_total_not_declared",
  "not_declared",
  "trace",
  "per_serving_calculated",
  "unit_unmapped",
  "unreadable",
] as const;
export const QuantityStatus = z.enum(QUANTITY_STATUS_VALUES);
export type QuantityStatus = z.infer<typeof QuantityStatus>;

/** Release profile of an oral medication (§6, carried verbatim). */
export const RELEASE_BUCKET_VALUES = [
  "standard",
  "extended_release",
  "delayed_release",
  "enteric_coated",
  "liquid",
  "unknown",
] as const;
export const ReleaseBucket = z.enum(RELEASE_BUCKET_VALUES);
export type ReleaseBucket = z.infer<typeof ReleaseBucket>;

/** Presentation weight of a substance on the sheet (§4.2). Not a risk score. */
export const SIGNIFICANCE_TIER_VALUES = [
  "rx",
  "notable",
  "routine",
  "minor",
] as const;
export const SignificanceTier = z.enum(SIGNIFICANCE_TIER_VALUES);
export type SignificanceTier = z.infer<typeof SignificanceTier>;

/** Which label section an ingredient was listed under (§4.2 rule 6–7). */
export const LABEL_SECTION_VALUES = ["active", "other"] as const;
export const LabelSection = z.enum(LABEL_SECTION_VALUES);
export type LabelSection = z.infer<typeof LabelSection>;

/** Regimen cadence (§6 `regimen.schedule`). */
export const SCHEDULE_KIND_VALUES = [
  "daily",
  "twice_daily",
  "three_times_daily",
  "four_times_daily",
  "every_other_day",
  "three_times_weekly",
  "twice_weekly",
  "weekly",
  "every_two_weeks",
  "monthly",
  "as_needed",
  "custom_note",
] as const;
export const ScheduleKind = z.enum(SCHEDULE_KIND_VALUES);
export type ScheduleKind = z.infer<typeof ScheduleKind>;

/** Optional timing hint for a regimen (§6 `regimen.timing`). */
export const REGIMEN_TIMING_VALUES = [
  "morning",
  "evening",
  "bedtime",
  "with_food",
  "empty_stomach",
] as const;
export const RegimenTiming = z.enum(REGIMEN_TIMING_VALUES);
export type RegimenTiming = z.infer<typeof RegimenTiming>;

/** How complete/combinable a computed daily total is (§5.3, §6 new enum). */
export const AGGREGATION_COMPLETENESS_VALUES = [
  "exact",
  "partial_unknown",
  "units_not_combined",
] as const;
export const AggregationCompleteness = z.enum(AGGREGATION_COMPLETENESS_VALUES);
export type AggregationCompleteness = z.infer<typeof AggregationCompleteness>;

/** Top-level product classification (§6 `product.kind`). */
export const PRODUCT_KIND_VALUES = ["rx", "otc_drug", "supplement"] as const;
export const ProductKind = z.enum(PRODUCT_KIND_VALUES);
export type ProductKind = z.infer<typeof ProductKind>;

/** How a product entered the system (§6 product source layer). */
export const PRODUCT_SOURCE_VALUES = ["manual", "extraction", "label_database"] as const;
export const ProductSource = z.enum(PRODUCT_SOURCE_VALUES);
export type ProductSource = z.infer<typeof ProductSource>;

/** Kind of a substance registry entry (§4.3). */
export const REGISTRY_KIND_VALUES = [
  "rx_active",
  "otc_drug_active",
  "nutrient",
  "botanical",
  "excipient",
  "other",
] as const;
export const RegistryKind = z.enum(REGISTRY_KIND_VALUES);
export type RegistryKind = z.infer<typeof RegistryKind>;

/** Provenance method for an ingredient amount / matched substance (§6). */
export const PROVENANCE_METHOD_VALUES = [
  "manual",
  "label_ocr",
  "claude_extraction",
  "registry",
  "seed_fixture",
  /** Transcribed by the NIH Dietary Supplement Label Database (DSLD). */
  "label_database",
] as const;
export const ProvenanceMethod = z.enum(PROVENANCE_METHOD_VALUES);
export type ProvenanceMethod = z.infer<typeof ProvenanceMethod>;

/**
 * Units we recognize on labels. Registry-convertible unit pairs (e.g. IU↔mcg
 * per-substance) live in the registry entry, not here (§5.3). `percent_dv` is a
 * relative unit and is never summed as an absolute amount.
 */
export const AMOUNT_UNIT_VALUES = [
  "mg",
  "mcg",
  "g",
  "IU",
  "mL",
  "mEq",
  "billion_cfu",
  "percent_dv",
] as const;
export const AmountUnit = z.enum(AMOUNT_UNIT_VALUES);
export type AmountUnit = z.infer<typeof AmountUnit>;

/** Normalization status of an exact drug product candidate (§6 identity layer). */
export const NORMALIZATION_STATUS_VALUES = [
  "unnormalized",
  "candidate",
  "confirmed",
] as const;
export const NormalizationStatus = z.enum(NORMALIZATION_STATUS_VALUES);
export type NormalizationStatus = z.infer<typeof NormalizationStatus>;

/** Neutral, non-alarmist severity for a curated interaction rule (§6, §8). */
export const INTERACTION_SEVERITY_VALUES = [
  "informational",
  "moderate",
  "significant",
] as const;
export const InteractionSeverity = z.enum(INTERACTION_SEVERITY_VALUES);
export type InteractionSeverity = z.infer<typeof InteractionSeverity>;

/** Validation flags raised during label extraction (§6 validation rules 1–5). */
export const EXTRACTION_VALIDATION_FLAG_VALUES = [
  "blend_inferred_amount_rejected",
  "clinical_language_detected",
  "phi_detected",
  "low_confidence",
  "unit_unmapped",
] as const;
export const ExtractionValidationFlag = z.enum(EXTRACTION_VALIDATION_FLAG_VALUES);
export type ExtractionValidationFlag = z.infer<typeof ExtractionValidationFlag>;
