import {
  BLEND_CHILD_STATUS,
  LabelExtraction,
  type AmountBasis,
  type AmountUnit,
  type ExtractionValidationFlag,
  type IngredientNode,
} from "@/lib/schemas";
import { amountBasis, readAmountUnit } from "@/lib/labels/amountUnit";
import { servingUnitOf } from "@/lib/labels/servingUnit";
import type { LabelEvidence, LabelRead, LineBox, RawExtraction, RawIngredientNode } from "./types";

/**
 * Deterministic extraction validation (docs/PLAN.md §6 rules 1–5, §8).
 *
 * `validateExtraction` is a pure function: a raw (possibly non-conforming)
 * extraction in, a schema-valid `LabelExtraction` plus the raised validation
 * flags out. It runs identically for the Claude client and the fixtures, so the
 * safety invariants hold regardless of the extraction source.
 *
 *   Rule 1 — a proprietary-blend child with a non-null amount and no source
 *            evidence is an *inferred* amount → reject it (null the amount) and
 *            raise `blend_inferred_amount_rejected`. Never infer a child amount.
 *   Rule 2 — blend children are `included_in_parent_total_not_declared` with
 *            null amounts. Enforced structurally on every blend child.
 *   Rule 3 — clinical-interpretation language in the extraction text →
 *            `clinical_language_detected` (perception only, never diagnosis).
 *   Rule 4 — PHI-like identifiers in the text → scrub in place +
 *            `phi_detected` (no PHI ever leaves extraction, §8).
 *   Rule 5 — overall or per-node confidence below threshold → `low_confidence`.
 *
 *   (unit) — an amount unit we do not recognize → null the unit, mark the node
 *            `unit_unmapped`, and raise `unit_unmapped` (§5.3).
 */

/** §6 rule 5 review threshold. Below this, a human should verify (§6, §8). */
export const CONFIDENCE_THRESHOLD = 0.6;

/**
 * Clinical-interpretation cues. Extraction is perception; any curative,
 * diagnostic, or dosing-advice phrasing is out of scope and must be flagged for
 * human review (§8) rather than trusted as a transcribed fact.
 */
const CLINICAL_LANGUAGE =
  /\b(treats?|treating|cures?|prevents?|heals?|diagnos\w+|therapy for|for the treatment of|lowers? your|reduces? your (?:blood|cholesterol|sugar)|relieves?|remed\w+)\b/iu;

/**
 * PHI patterns to scrub (§8): phone, SSN, MRN, Rx number, dates (DOB), and
 * explicit patient/DOB labels. Synthetic fixtures carry none of these; this
 * exists so a stray identifier from a real label is removed, not surfaced.
 */
const PHI_PATTERNS: RegExp[] = [
  /\b\d{3}[-.\s]\d{2}[-.\s]\d{4}\b/gu, // SSN-like
  /\b\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/gu, // phone
  /\bMRN[:#\s]*\w+/giu, // medical record number
  /\bRx[:#\s]*\d+/giu, // prescription number
  /\bDOB[:#\s]*\S+/giu, // date of birth label
  /\bPatient[:#\s]*[A-Za-z ,.'-]+/giu, // patient name label
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/gu, // bare date (DOB on labels)
];

const REDACTION = "[redacted]";

/** Scrub PHI from a free-text field; report whether anything was removed. */
function scrubPhi(text: string): { text: string; scrubbed: boolean } {
  let scrubbed = false;
  let out = text;
  for (const pattern of PHI_PATTERNS) {
    out = out.replace(pattern, () => {
      scrubbed = true;
      return REDACTION;
    });
  }
  return { text: out, scrubbed };
}

function sanitizeNode(
  raw: RawIngredientNode,
  flags: Set<ExtractionValidationFlag>,
  isBlendChild: boolean,
): IngredientNode {
  // Rule 4 — scrub PHI from any free text this node carries.
  const scrubbedName = scrubPhi(raw.name);
  const scrubbedSourceText =
    raw.provenance.source_text === null
      ? { text: null as string | null, scrubbed: false }
      : scrubPhi(raw.provenance.source_text);
  if (scrubbedName.scrubbed || scrubbedSourceText.scrubbed) {
    flags.add("phi_detected");
  }

  // Rule 3 — clinical-interpretation language anywhere in the text.
  if (CLINICAL_LANGUAGE.test(raw.name) || CLINICAL_LANGUAGE.test(raw.provenance.source_text ?? "")) {
    flags.add("clinical_language_detected");
  }

  // Rule 5 — sub-threshold confidence needs human review.
  if (raw.confidence < CONFIDENCE_THRESHOLD) {
    flags.add("low_confidence");
  }

  // Unit mapping — an unrecognized unit is dropped and marked (§5.3). An
  // equivalent ("667 mcg DFE") keeps its basis beside the mass unit.
  let unit: AmountUnit | null = null;
  let basis: AmountBasis | null = amountBasis(raw.amount_basis);
  let value: number | null = raw.amount.value;
  let quantityStatus = raw.quantity_status;
  if (raw.amount.unit !== null) {
    const mapped = readAmountUnit(raw.amount.unit);
    if (mapped) {
      unit = mapped.unit;
      basis = mapped.basis ?? basis;
    } else {
      flags.add("unit_unmapped");
      unit = null;
      quantityStatus = "unit_unmapped";
    }
  }
  // A basis describes a mass; without a whole mass amount there is none to describe.
  if (value === null || (unit !== "mcg" && unit !== "mg")) basis = null;

  // Rules 1 & 2 — blend children never carry a declared amount.
  if (isBlendChild) {
    if (value !== null && !raw.provenance.has_source_evidence) {
      // Rule 1: a non-null amount with no source evidence is inferred → reject.
      flags.add("blend_inferred_amount_rejected");
    }
    // Rule 2: fold every blend child to the null-amount blend status.
    value = null;
    unit = null;
    basis = null;
    quantityStatus = BLEND_CHILD_STATUS;
  }

  const children = raw.is_proprietary_blend
    ? raw.children.map((child) => sanitizeNode(child, flags, true))
    : [];

  return {
    name: scrubbedName.text,
    matched_registry_substance: raw.matched_registry_substance,
    amount: { value, unit },
    ...(basis ? { amount_basis: basis } : {}),
    quantity_status: quantityStatus,
    label_section: raw.label_section,
    provenance: { ...raw.provenance, source_text: scrubbedSourceText.text },
    confidence: raw.confidence,
    is_proprietary_blend: raw.is_proprietary_blend,
    children,
  };
}

/**
 * Enforce §6 rules 1–5 on a raw extraction, returning a schema-valid
 * `LabelExtraction` whose `validation_flags` record every rule that fired.
 * Throws only if sanitization somehow left the tree schema-invalid — a bug in
 * this function, not bad input.
 */
export function validateExtraction(raw: RawExtraction): LabelExtraction {
  const flags = new Set<ExtractionValidationFlag>();

  const ingredients = raw.ingredients.map((node) => sanitizeNode(node, flags, false));

  if (raw.overall_confidence < CONFIDENCE_THRESHOLD) {
    flags.add("low_confidence");
  }

  // Provenance is model/prompt/hash only — never the image, never PHI (§8).
  return LabelExtraction.parse({
    id: raw.id,
    extracted_at: raw.extracted_at,
    ingredients,
    overall_confidence: raw.overall_confidence,
    validation_flags: [...flags],
    provenance: raw.provenance,
  });
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** [left, top, right, bottom] in thousandths of the photo → fractions, or null when it is not a box. */
function lineBox(region: readonly number[] | null | undefined): LineBox | null {
  if (!Array.isArray(region) || region.length !== 4 || !region.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [left, top, right, bottom] = region.map((n) => clamp01(n / 1000)) as [number, number, number, number];
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * Where the read saw each line, keyed like the validated tree: `sanitizeNode`
 * keeps every top-level line in order and members only under a blend, so a
 * raw node's path is its validated node's path.
 */
function evidenceOf(raw: RawExtraction): LabelEvidence {
  const boxes: Record<string, LineBox> = {};
  raw.ingredients.forEach((node, i) => {
    const box = lineBox(node.region);
    if (box) boxes[String(i)] = box;
    if (!node.is_proprietary_blend) return;
    node.children.forEach((child, j) => {
      const childBox = lineBox(child.region);
      if (childBox) boxes[`${i}.${j}`] = childBox;
    });
  });
  const turn = raw.turn === 90 || raw.turn === 180 || raw.turn === 270 ? raw.turn : 0;
  const quantity = raw.serving?.quantity;
  // "Tablets", "Vegetarian Capsule(s)" → the unit a person counts.
  const unit = raw.serving?.unit ? servingUnitOf(raw.serving.unit) : null;
  const serving = raw.serving && (unit !== null || typeof quantity === "number")
    ? { quantity: typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0 ? quantity : null, unit }
    : null;
  return { serving, turn, boxes };
}

/** A raw read as the validated extraction plus where its lines were seen. */
export function readFromRaw(raw: RawExtraction): LabelRead {
  return { extraction: validateExtraction(raw), evidence: evidenceOf(raw) };
}

/** Re-export for callers building `RawExtraction` result shapes. */
export type { RawExtraction, RawIngredientNode } from "./types";
