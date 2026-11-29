import type { LabelExtraction } from "@/lib/schemas";
import { readFromRaw } from "./validation";
import { DEFAULT_FIXTURE_KEY, extractionFixtures } from "./fixtures";
import type { ExtractionInput, LabelExtractor, LabelRead } from "./types";

/**
 * Deterministic fixture extractor (docs/PLAN.md §7). Used whenever no live
 * reader is configured, so the extraction flow — and its §6 validation — runs
 * identically offline. The image bytes are never read or stored (§8): the
 * extractor returns a synthetic label chosen by `fixtureKey`.
 */
export class FixtureLabelExtractor implements LabelExtractor {
  async read(input: ExtractionInput): Promise<LabelRead> {
    const key =
      input.fixtureKey && extractionFixtures[input.fixtureKey]
        ? input.fixtureKey
        : DEFAULT_FIXTURE_KEY;
    // Run through the same validation the model-backed readers use, so rule
    // enforcement is source-independent.
    return readFromRaw(extractionFixtures[key]!);
  }

  async extract(input: ExtractionInput): Promise<LabelExtraction> {
    return (await this.read(input)).extraction;
  }
}
