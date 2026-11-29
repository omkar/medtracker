import { z } from "zod";
import { InteractionSeverity, RegistryKind, SignificanceTier } from "./enums";
import { ReferenceAmount, UnitConversion } from "./common";

/**
 * `substance_registry` (§4.3) and `interaction_rule` (§6). Curated seed data;
 * user data never edits the registry. The full seed is built in lane 1.2; the
 * schema here is the shared contract both lanes and the fixtures use.
 */

/** Nutrient-specific reference data: DV, UL, and unit conversions (§5.3). */
export const NutrientReference = z.object({
  dv: ReferenceAmount.nullable().default(null),
  /** NIH Tolerable Upper Intake Level; null when the nutrient has no UL (§4.2). */
  ul: ReferenceAmount.nullable().default(null),
  unit_conversions: UnitConversion.array().default([]),
});
export type NutrientReference = z.infer<typeof NutrientReference>;

export const SubstanceRegistryEntry = z
  .object({
    normalized_name: z.string().min(1),
    aliases: z.string().min(1).array().default([]),
    kind: RegistryKind,
    default_tier: SignificanceTier,
    flags: z
      .object({
        known_interactor: z.boolean().default(false),
        narrow_therapeutic_index: z.boolean().default(false),
      })
      .default({ known_interactor: false, narrow_therapeutic_index: false }),
    /** Present only for nutrients (kind === "nutrient"). */
    nutrient: NutrientReference.nullable().default(null),
  })
  .superRefine((entry, ctx) => {
    if (entry.kind === "nutrient" && entry.nutrient === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["nutrient"],
        message: "A nutrient registry entry must carry nutrient reference data (§4.3).",
      });
    }
    if (entry.kind !== "nutrient" && entry.nutrient !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["nutrient"],
        message: "Only nutrient entries may carry nutrient reference data.",
      });
    }
  });
export type SubstanceRegistryEntry = z.infer<typeof SubstanceRegistryEntry>;

/**
 * `interaction_rule` — curated seed only in MVP (§6). Language is neutral and
 * clinician-verification-oriented (§8); no diagnostic or alarmist framing.
 */
export const InteractionRule = z.object({
  substance_a: z.string().min(1),
  substance_b: z.string().min(1),
  severity: InteractionSeverity,
  citation: z.string().min(1),
  clinician_note: z.string().min(1),
});
export type InteractionRule = z.infer<typeof InteractionRule>;
