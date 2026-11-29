import type {
  ExtractionProvenance,
  LabelExtraction,
  LabelSection,
  Provenance,
  QuantityStatus,
} from "@/lib/schemas";

/**
 * `LabelExtractor` — the perception boundary (docs/PLAN.md §5.2, §7.4, §8).
 *
 * Extraction turns a label image into a structured ingredient tree. It is
 * *perception only* — never clinical interpretation (§8). Two implementations
 * sit behind this one interface: a Claude-backed client and a deterministic
 * fixture extractor. Callers select via `getLabelExtractor()` and never depend
 * on which one is live, so the whole app runs offline with no API key (§7).
 *
 * SAFETY (§8): the input image is processed transiently and never stored. The
 * `ExtractionInput` is not persisted, and `LabelExtraction.provenance` keeps
 * only an image hash + model/prompt version — never the image bytes, never PHI.
 */

/** The transient image handed to an extractor. Never persisted (§8). */
export interface ExtractionInput {
  /** Base64-encoded image bytes (no data: prefix). Transient — not stored. */
  imageBase64: string;
  /** MIME type, e.g. "image/jpeg" or "image/png". */
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  /**
   * Optional fixture selector (fixture mode only): which synthetic label to
   * return. Ignored by the Claude client. Lets tests pin a specific case.
   */
  fixtureKey?: string;
}

/** A line's place in the photo, as fractions (0 to 1) of its width and height. */
export interface LineBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * What a read saw beside the ingredient tree, so a person can check a line
 * against their own photo. Never persisted: it describes the transient image.
 */
export interface LabelEvidence {
  /** The "Serving Size" line, when the photo shows it. */
  serving: { quantity: number | null; unit: string | null } | null;
  /** Degrees clockwise the photo must be turned for its text to read upright. */
  turn: 0 | 90 | 180 | 270;
  /**
   * Where each ingredient line is, keyed by its path in `extraction.ingredients`
   * ("0", or "3.1" for the second member of the fourth line's blend). A line
   * the reader could not place has no entry.
   */
  boxes: Record<string, LineBox>;
}

/** A validated read of one photo, with where its lines were seen. */
export interface LabelRead {
  extraction: LabelExtraction;
  evidence: LabelEvidence;
}

export interface LabelExtractor {
  /** Extract a validated label from a transient image. */
  extract(input: ExtractionInput): Promise<LabelExtraction>;
  /** The same read, with the serving line and where each line is in the photo. */
  read(input: ExtractionInput): Promise<LabelRead>;
}

/**
 * A raw, pre-validation extraction — the shape a model (or a fixture) produces
 * before the §6 validation rules 1–5 are enforced. Deliberately looser than the
 * domain schema: `amount.unit` is a free string (so an unmapped unit is
 * representable), and blend children may carry inferred amounts (so rule 1 has
 * something to reject). `validateExtraction` sanitizes this into a schema-valid
 * `LabelExtraction`.
 */
export interface RawExtraction {
  id: string;
  extracted_at: string;
  ingredients: RawIngredientNode[];
  overall_confidence: number;
  provenance: ExtractionProvenance;
  /** The "Serving Size" line as read, unit in the reader's own words. */
  serving?: { quantity: number | null; unit: string | null } | null;
  /** Degrees clockwise the photo must be turned to read upright. */
  turn?: number | null;
}

export interface RawIngredientNode {
  name: string;
  matched_registry_substance: string | null;
  amount: { value: number | null; unit: string | null };
  /** "DFE", "RAE", "NE" or "alpha-TE" when the label states an equivalent. */
  amount_basis?: string | null;
  quantity_status: QuantityStatus;
  label_section: LabelSection;
  provenance: Provenance;
  confidence: number;
  is_proprietary_blend: boolean;
  children: RawIngredientNode[];
  /** The line's box in the photo: [left, top, right, bottom] in thousandths. */
  region?: readonly number[] | null;
}
