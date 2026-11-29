import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LabelExtraction } from "@/lib/schemas";
import {
  ClaudeCodeLabelExtractor,
  ClaudeLabelExtractor,
  FixtureLabelExtractor,
  getLabelExtractor,
  labelReaderMode,
  type ExtractionInput,
} from "./index";

/**
 * `LabelExtractor` interface + fixture-mode behavior (§7.4, §8). Runs with NO
 * ANTHROPIC_API_KEY — the factory must select fixtures, and fixtures must
 * produce schema-valid extractions with the image handled transiently.
 */

const IMAGE: ExtractionInput = {
  // A distinctive marker so we can prove it never appears in the output (§8).
  imageBase64: "TRANSIENT-IMAGE-MARKER-should-not-be-persisted",
  mediaType: "image/png",
};

let savedKey: string | undefined;

beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY;
});

afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
});

describe("getLabelExtractor — swaps on ANTHROPIC_API_KEY", () => {
  it("returns the fixture extractor when no key is set", () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(getLabelExtractor()).toBeInstanceOf(FixtureLabelExtractor);
  });

  it("returns the fixture extractor when the key is empty", () => {
    process.env.ANTHROPIC_API_KEY = "   ";
    expect(getLabelExtractor()).toBeInstanceOf(FixtureLabelExtractor);
  });

  it("returns the Claude client when a key is present", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
    expect(getLabelExtractor()).toBeInstanceOf(ClaudeLabelExtractor);
  });
});

describe("labelReaderMode: which reader is live", () => {
  const mode = (env: { NODE_ENV: string; ANTHROPIC_API_KEY?: string; LABEL_READER?: string }) => {
    vi.stubEnv("ANTHROPIC_API_KEY", env.ANTHROPIC_API_KEY ?? "");
    vi.stubEnv("LABEL_READER", env.LABEL_READER ?? "");
    vi.stubEnv("NODE_ENV", env.NODE_ENV);
    return labelReaderMode();
  };
  afterEach(() => vi.unstubAllEnvs());

  it("uses the API whenever a key is set", () => {
    expect(mode({ NODE_ENV: "production", ANTHROPIC_API_KEY: "sk-ant-test-key" })).toBe("api");
    expect(mode({ NODE_ENV: "development", ANTHROPIC_API_KEY: "sk-ant-test-key", LABEL_READER: "claude-code" })).toBe("api");
  });

  it("uses the Claude Code on this computer under the dev server, with nothing to set up", () => {
    expect(mode({ NODE_ENV: "development" })).toBe("claude-code");
    expect(getLabelExtractor()).toBeInstanceOf(ClaudeCodeLabelExtractor);
  });

  it("can be turned off, and asked for outside the dev server", () => {
    expect(mode({ NODE_ENV: "development", LABEL_READER: "off" })).toBe("fixtures");
    expect(mode({ NODE_ENV: "test" })).toBe("fixtures");
    expect(mode({ NODE_ENV: "test", LABEL_READER: "claude-code" })).toBe("claude-code");
  });

  it("never serves a personal login from a production build", () => {
    expect(mode({ NODE_ENV: "production" })).toBe("fixtures");
    expect(mode({ NODE_ENV: "production", LABEL_READER: "claude-code" })).toBe("fixtures");
    expect(getLabelExtractor()).toBeInstanceOf(FixtureLabelExtractor);
  });
});

describe("FixtureLabelExtractor", () => {
  const extractor = new FixtureLabelExtractor();

  it("produces a schema-valid extraction for the default label", async () => {
    const result = await extractor.extract(IMAGE);
    expect(() => LabelExtraction.parse(result)).not.toThrow();
    expect(result.ingredients.length).toBeGreaterThan(0);
  });

  it("returns the requested fixture by key", async () => {
    const result = await extractor.extract({ ...IMAGE, fixtureKey: "blend" });
    expect(result.ingredients[0]!.is_proprietary_blend).toBe(true);
    // A clean blend label already satisfies rules 1–2, so no flags fire.
    expect(result.validation_flags).toEqual([]);
    // Blend children carry null amounts (rule 2).
    for (const child of result.ingredients[0]!.children) {
      expect(child.amount.value).toBeNull();
    }
  });

  it("reads the bottle-check photo with its serving line and where each line sits", async () => {
    const { extraction, evidence } = await extractor.read({ ...IMAGE, fixtureKey: "hsn-bottle" });
    expect(() => LabelExtraction.parse(extraction)).not.toThrow();
    expect(evidence.serving).toEqual({ quantity: 2, unit: "capsule" });
    expect(evidence.turn).toBe(0);
    expect(Object.keys(evidence.boxes)).toHaveLength(extraction.ingredients.length);
    // Glare hid the manganese amount: it is unread, not guessed.
    const manganese = extraction.ingredients.find((n) => n.name.startsWith("Manganese"))!;
    expect(manganese).toMatchObject({ amount: { value: null, unit: null }, quantity_status: "unreadable" });
  });

  it("processes the image transiently — no image bytes in the output (§8)", async () => {
    const result = await extractor.extract(IMAGE);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(IMAGE.imageBase64);
    // Provenance keeps only a hash + model/prompt version — never the image.
    expect(result.provenance.image_hash).toMatch(/^sha256:/);
    expect(result.provenance).not.toHaveProperty("image");
    expect(result.provenance).not.toHaveProperty("imageBase64");
  });
});
