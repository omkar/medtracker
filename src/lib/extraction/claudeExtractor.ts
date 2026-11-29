import Anthropic from "@anthropic-ai/sdk";
import { ModelLabelExtractor, SYSTEM_PROMPT, USER_INSTRUCTION } from "./prompt";
import type { ExtractionInput } from "./types";

/**
 * Claude-backed label extractor (docs/PLAN.md §5.2, §7.4, §8).
 *
 * Sends the transient label image to the Anthropic API as a base64 image block
 * with the shared prompt (`prompt.ts`), which asks for a structured ingredient
 * tree and runs the reply through the shared §6 validation. Model is
 * `ANTHROPIC_MODEL_EXTRACTION` (default `claude-opus-4-8`).
 */

export { PROMPT_VERSION } from "./prompt";

const DEFAULT_MODEL = "claude-opus-4-8";

function resolveModel(): string {
  const model = process.env.ANTHROPIC_MODEL_EXTRACTION;
  return model && model.trim().length > 0 ? model : DEFAULT_MODEL;
}

export class ClaudeLabelExtractor extends ModelLabelExtractor {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    super();
    this.client = new Anthropic({ apiKey });
  }

  protected async ask(input: ExtractionInput): Promise<{ text: string; model: string }> {
    const model = resolveModel();
    const response = await this.client.messages.create({
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: input.mediaType,
                data: input.imageBase64,
              },
            },
            { type: "text", text: USER_INSTRUCTION },
          ],
        },
      ],
    });

    const text = response.content.find((block) => block.type === "text");
    if (!text || text.type !== "text") {
      throw new Error("Label extraction returned no text content.");
    }
    return { text: text.text, model };
  }
}
