import { createHash, randomUUID } from "node:crypto";
import { matchIngredientName } from "@/lib/registry";
import { readFromRaw } from "./validation";
import type {
  ExtractionInput,
  LabelExtractor,
  LabelRead,
  RawExtraction,
  RawIngredientNode,
} from "./types";
import type { LabelExtraction } from "@/lib/schemas";

/**
 * The one prompt every model-backed label reader sends, and the one parser for
 * what comes back (docs/PLAN.md §5.2, §8). The Anthropic API client and the
 * local Claude Code reader differ only in how the photo reaches the model.
 *
 * The domain `label_extraction` schema is recursive (proprietary-blend trees),
 * which structured outputs do not support, so the model is asked for JSON and
 * the result is validated with Zod by `validateExtraction`. Extraction is
 * perception only; the image is hashed for provenance and never stored (§8).
 */

export const PROMPT_VERSION = "extract-v2";

export const SYSTEM_PROMPT = [
  "You transcribe medication and supplement labels into structured data.",
  "You are a perception tool, not a clinician: never add dosing advice,",
  "diagnoses, or treatment claims. Transcribe only what the label shows.",
  "Never infer a proprietary-blend child's amount: if the label folds an",
  "ingredient into a blend total, leave its amount null.",
].join(" ");

export const USER_INSTRUCTION = [
  "Transcribe this photo of a medication or supplement label as one JSON object:",
  '{ "turn": 0|90|180|270, "serving": { "quantity": number|null, "unit": string|null } | null, "ingredients": IngredientNode[], "overall_confidence": number }',
  "IngredientNode =",
  '{ "name": string, "amount": { "value": number|null, "unit": string|null }, "amount_basis": "DFE"|"RAE"|"NE"|"alpha-TE"|null,',
  '  "quantity_status": string, "label_section": "active"|"other",',
  '  "provenance": { "method": "claude_extraction", "source_text": string|null, "has_source_evidence": boolean },',
  '  "confidence": number, "is_proprietary_blend": boolean, "children": IngredientNode[], "region": [left, top, right, bottom]|null }',
  "Rules:",
  '- "turn": degrees clockwise the photo must be turned for the label text to read upright.',
  '- "serving": the Serving Size line ("Serving Size 2 Tablets" is { "quantity": 2, "unit": "tablet" }), or null when the photo does not show it. Use the singular unit word.',
  '- One node per printed line of the Supplement Facts or Drug Facts panel, in label order, with "label_section": "active". One node per item of an "Other ingredients" or "Inactive ingredients" list, with "label_section": "other", a null amount and "quantity_status": "not_declared".',
  '- "name": the line\'s name as printed, including any "(as ...)" form. Leave out a line whose name you cannot read, and an item cut off by the edge of the photo.',
  '- "amount.unit" is one of mg, mcg, g, IU, mL, mEq, billion_cfu. When a line prints two amounts ("25 mcg (1,000 IU)"), use the first. For an equivalent ("667 mcg DFE", "16 mg NE", "900 mcg RAE"), put mcg or mg in "amount.unit" and the basis in "amount_basis".',
  '- "quantity_status": "declared_exact" for a plain amount; "declared_maximum" for "less than"; "declared_minimum" for "at least"; "not_declared" when the label gives no amount; "unreadable" when an amount is printed but you cannot read it; "proprietary_blend_total" for a blend\'s total, whose members are "children" with null amounts and "included_in_parent_total_not_declared".',
  '- "provenance.source_text": the amount exactly as printed on that line ("25 mcg (1,000 IU)"), or null. "has_source_evidence" is true when you read the amount in this photo.',
  '- "region": the line\'s box in the photo as given (before any turn), in thousandths of its width and height: [left, top, right, bottom], each 0 to 1000. null when unsure.',
  '- "confidence": 0 to 1 for each line; below 0.6 when glare, blur, a curve or a cut-off edge makes it uncertain. Never guess a number you cannot read: use a null value and "unreadable".',
  "- Transcribe only what this photo shows. When the panel is cut off, give the lines that are visible and nothing from memory.",
  "Return only the JSON object, no prose and no code fence.",
].join("\n");

/** The JSON object in a model's reply, tolerating a code fence or stray prose around it. */
export function parseModelJson(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("The label reader did not return a result. Try the photo again.");
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // Falls through to the plain message below.
  }
  throw new Error("The label reader returned something unreadable. Try the photo again.");
}

/**
 * Coerce untrusted model JSON into the RawIngredientNode shape defensively. A
 * line without a readable name is dropped: there is nothing to list or to
 * compare it with. The registry match is this app's own exact name-or-alias
 * lookup, never the model's opinion (§4.2 rule 7).
 */
function coerceNode(value: unknown): RawIngredientNode | null {
  const node = (value ?? {}) as Record<string, unknown>;
  const name = typeof node.name === "string" ? node.name.trim() : "";
  if (!name || /^\[[^\]]*\]$/u.test(name) || /\b(unreadable|cut off)\b/iu.test(name)) return null;
  const amount = (node.amount ?? {}) as Record<string, unknown>;
  const provenance = (node.provenance ?? {}) as Record<string, unknown>;
  const value_ = typeof amount.value === "number" && Number.isFinite(amount.value) && amount.value > 0 ? amount.value : null;
  return {
    name,
    matched_registry_substance: matchIngredientName(name),
    amount: {
      value: value_,
      unit: typeof amount.unit === "string" && amount.unit.trim() ? amount.unit.trim() : null,
    },
    amount_basis: typeof node.amount_basis === "string" ? node.amount_basis : null,
    quantity_status: (typeof node.quantity_status === "string"
      ? node.quantity_status
      : "unreadable") as RawIngredientNode["quantity_status"],
    label_section: node.label_section === "other" ? "other" : "active",
    provenance: {
      method: "claude_extraction",
      source_text:
        typeof provenance.source_text === "string" ? provenance.source_text : null,
      has_source_evidence: provenance.has_source_evidence === true,
    },
    confidence: typeof node.confidence === "number" ? Math.min(1, Math.max(0, node.confidence)) : 0,
    is_proprietary_blend: node.is_proprietary_blend === true,
    children: coerceNodes(node.children),
    region: Array.isArray(node.region) ? (node.region as number[]) : null,
  };
}

function coerceNodes(value: unknown): RawIngredientNode[] {
  return Array.isArray(value) ? value.map(coerceNode).filter((node) => node !== null) : [];
}

/** A model's reply as a raw extraction, with provenance for the photo it read. */
export function rawFromModelText(text: string, meta: { model: string; imageBase64: string }): RawExtraction {
  const parsed = parseModelJson(text);
  const serving = (parsed.serving ?? null) as { quantity?: unknown; unit?: unknown } | null;
  const confidence = typeof parsed.overall_confidence === "number" ? parsed.overall_confidence : 0;
  return {
    id: randomUUID(),
    extracted_at: new Date().toISOString(),
    ingredients: coerceNodes(parsed.ingredients),
    overall_confidence: Math.min(1, Math.max(0, confidence)),
    serving: serving && typeof serving === "object"
      ? {
          quantity: typeof serving.quantity === "number" ? serving.quantity : null,
          unit: typeof serving.unit === "string" ? serving.unit : null,
        }
      : null,
    turn: typeof parsed.turn === "number" ? parsed.turn : 0,
    provenance: {
      // The image itself is hashed for provenance and then discarded (§8).
      image_hash: `sha256:${createHash("sha256").update(meta.imageBase64).digest("hex")}`,
      model: meta.model,
      prompt_version: PROMPT_VERSION,
    },
  };
}

/**
 * A label reader backed by a model. Subclasses only carry the photo to the
 * model and bring its reply back; the prompt, parsing and §6 validation are
 * shared, so the safety rules hold whichever way the photo travelled.
 */
export abstract class ModelLabelExtractor implements LabelExtractor {
  /** Send the photo with the shared prompt; return the model's reply and its name. */
  protected abstract ask(input: ExtractionInput): Promise<{ text: string; model: string }>;

  async read(input: ExtractionInput): Promise<LabelRead> {
    const { text, model } = await this.ask(input);
    return readFromRaw(rawFromModelText(text, { model, imageBase64: input.imageBase64 }));
  }

  async extract(input: ExtractionInput): Promise<LabelExtraction> {
    return (await this.read(input)).extraction;
  }
}
