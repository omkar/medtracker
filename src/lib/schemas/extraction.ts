import { z } from "zod";
import { ExtractionValidationFlag } from "./enums";
import { Confidence, Id, IsoDateTime } from "./common";
import { IngredientNode } from "./ingredient";

/**
 * `label_extraction` — raw structured extraction plus validation flags and
 * provenance (§6). Ships in Phase 3; the schema is defined here so the shared
 * types exist from day 1 and fixtures can reference them.
 *
 * SAFETY (§8): images are processed transiently and NOT stored. Provenance keeps
 * only an image hash plus the model/prompt version — never the image itself and
 * never PHI. The provenance schema deliberately has no field for raw image data.
 */
export const ExtractionProvenance = z.object({
  image_hash: z.string().min(1),
  model: z.string().min(1),
  prompt_version: z.string().min(1),
});
export type ExtractionProvenance = z.infer<typeof ExtractionProvenance>;

export const LabelExtraction = z.object({
  id: Id,
  extracted_at: IsoDateTime,
  /** The parsed ingredient tree the extractor produced (perception only). */
  ingredients: IngredientNode.array(),
  overall_confidence: Confidence,
  validation_flags: ExtractionValidationFlag.array().default([]),
  provenance: ExtractionProvenance,
});
export type LabelExtraction = z.infer<typeof LabelExtraction>;
