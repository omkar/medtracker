import { z } from "zod";
import { AmountUnit, ProvenanceMethod } from "./enums";

/**
 * Shared value objects reused across the domain entities (§6).
 */

/** A stable identifier. MVP uses opaque strings (uuid/nanoid at the edges). */
export const Id = z.string().min(1);
export type Id = z.infer<typeof Id>;

/** An ISO-8601 timestamp string. */
export const IsoDateTime = z.string().datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTime>;

/** An ISO-8601 date (no time) — used for optional regimen start dates. */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "expected YYYY-MM-DD");
export type IsoDate = z.infer<typeof IsoDate>;

/** A confidence score in [0, 1]. Sub-threshold values trigger review (§6 rule 5). */
export const Confidence = z.number().min(0).max(1);
export type Confidence = z.infer<typeof Confidence>;

/**
 * A measured amount. `value` must be strictly positive when present; `null`
 * means the amount is not quantifiable (blend members, `not_declared`, etc.).
 * Amount and unit travel together so we never sum a bare number.
 */
export const Amount = z.object({
  value: z.number().finite().positive().nullable(),
  unit: AmountUnit.nullable(),
});
export type Amount = z.infer<typeof Amount>;

/**
 * Where a fact came from. `has_source_evidence` records whether an explicit
 * label/source basis exists for the amount — the discriminator for blend
 * validation rule 1 (an inferred child amount has no source evidence).
 */
export const Provenance = z.object({
  method: ProvenanceMethod,
  source_text: z.string().nullable(),
  has_source_evidence: z.boolean(),
});
export type Provenance = z.infer<typeof Provenance>;

/** A DV/UL reference amount for a nutrient registry entry (§4.3, §5.3). */
export const ReferenceAmount = z.object({
  amount: z.number().positive(),
  unit: AmountUnit,
});
export type ReferenceAmount = z.infer<typeof ReferenceAmount>;

/**
 * A per-substance unit conversion factor (§5.3). `factor` converts `from_unit`
 * to `to_unit` by multiplication (e.g. vitamin D: 40 IU = 1 mcg ⇒
 * from_unit IU, to_unit mcg, factor 0.025).
 */
export const UnitConversion = z.object({
  from_unit: AmountUnit,
  to_unit: AmountUnit,
  factor: z.number().positive(),
});
export type UnitConversion = z.infer<typeof UnitConversion>;
