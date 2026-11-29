import { ClaudeCodeLabelExtractor } from "./claudeCodeExtractor";
import { ClaudeLabelExtractor } from "./claudeExtractor";
import { FixtureLabelExtractor } from "./fixtureExtractor";
import type { LabelExtractor } from "./types";

/**
 * Which label reader is live (docs/PLAN.md §7.4, §8):
 *
 *  - `api`: the Anthropic API, whenever `ANTHROPIC_API_KEY` is present. The
 *    only reader a deployed server can use.
 *  - `claude-code`: the Claude Code CLI signed in on this computer, so a
 *    developer reads photos with the Claude login they already have and no
 *    key. The default under `next dev`; `LABEL_READER=claude-code` asks for it
 *    elsewhere and `LABEL_READER=off` turns it off. Never in a production
 *    build: a personal login is not for serving other people. See
 *    `claudeCodeExtractor.ts`.
 *  - `fixtures`: neither. Deterministic sample labels only, so tests and e2e
 *    run offline with no keys, and an uploaded photo is refused.
 */
export type LabelReaderMode = "api" | "claude-code" | "fixtures";

export function labelReaderMode(): LabelReaderMode {
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "api";
  const env = process.env.NODE_ENV;
  const asked = process.env.LABEL_READER?.trim();
  if (env !== "production" && (asked === "claude-code" || (!asked && env === "development"))) return "claude-code";
  return "fixtures";
}

/** Callers depend on the interface, never on which implementation is live. */
export function getLabelExtractor(): LabelExtractor {
  const mode = labelReaderMode();
  if (mode === "api") return new ClaudeLabelExtractor(process.env.ANTHROPIC_API_KEY!.trim());
  if (mode === "claude-code") return new ClaudeCodeLabelExtractor();
  return new FixtureLabelExtractor();
}

export { ClaudeCodeLabelExtractor } from "./claudeCodeExtractor";
export { ClaudeLabelExtractor } from "./claudeExtractor";
export { FixtureLabelExtractor } from "./fixtureExtractor";
export { validateExtraction, readFromRaw, CONFIDENCE_THRESHOLD } from "./validation";
export {
  extractionToAddedProduct,
  type ExtractionProductInput,
  type ExtractionRegimenDraft,
} from "./toProduct";
export {
  extractionFixtures,
  DEFAULT_FIXTURE_KEY,
} from "./fixtures";
export type {
  ExtractionInput,
  LabelEvidence,
  LabelExtractor,
  LabelRead,
  LineBox,
  RawExtraction,
  RawIngredientNode,
} from "./types";
