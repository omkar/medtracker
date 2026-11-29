import { describe, expect, it } from "vitest";
import { LabelExtraction } from "@/lib/schemas";
import { ModelLabelExtractor, PROMPT_VERSION, parseModelJson, rawFromModelText } from "./prompt";
import type { ExtractionInput } from "./types";

/**
 * The shared parser for what a model-backed label reader returns. The reply
 * is untrusted text: these pin that it is coerced, never trusted, and that the
 * safety rules hold whichever way the photo reached the model.
 */

const IMAGE: ExtractionInput = { imageBase64: "TRANSIENT-IMAGE-MARKER", mediaType: "image/jpeg" };
const META = { model: "test-model", imageBase64: IMAGE.imageBase64 };

function node(name: unknown, value: unknown, unit: unknown, patch: Record<string, unknown> = {}) {
  return {
    name,
    amount: { value, unit },
    quantity_status: "declared_exact",
    label_section: "active",
    provenance: { method: "claude_extraction", source_text: `${String(value)} ${String(unit)}`, has_source_evidence: true },
    confidence: 0.95,
    is_proprietary_blend: false,
    children: [],
    region: [100, 200, 900, 240],
    ...patch,
  };
}

const reply = (body: Record<string, unknown>) => JSON.stringify({ turn: 0, serving: null, overall_confidence: 0.9, ingredients: [], ...body });

/** A reader whose model always answers `text`. */
class Canned extends ModelLabelExtractor {
  constructor(private readonly text: string) { super(); }
  protected async ask() { return { text: this.text, model: "test-model" }; }
}

describe("parseModelJson", () => {
  it("finds the object inside a code fence or stray prose", () => {
    expect(parseModelJson('Here it is:\n```json\n{ "turn": 90 }\n```\nDone.')).toEqual({ turn: 90 });
  });

  it("refuses a reply with no object, or one that does not parse", () => {
    expect(() => parseModelJson("I can't read that photo.")).toThrow("did not return a result");
    expect(() => parseModelJson('{ "turn": 90, }')).toThrow("unreadable");
    expect(() => parseModelJson("[1, 2]")).toThrow();
  });
});

describe("rawFromModelText", () => {
  it("matches the registry by this app's exact names, never by the model's say-so", () => {
    const raw = rawFromModelText(reply({ ingredients: [
      node("Vitamin C (as ascorbic acid)", 250, "mg", { matched_registry_substance: "warfarin" }),
      node("Mystery Root Complex", 100, "mg", { matched_registry_substance: "vitamin c" }),
    ] }), META);
    expect(raw.ingredients.map((n) => n.matched_registry_substance)).toEqual(["vitamin c", null]);
  });

  it("drops a line whose name could not be read, since there is nothing to list", () => {
    const raw = rawFromModelText(reply({ ingredients: [
      node("Zinc", 15, "mg"), node("", 5, "mg"), node("[unreadable]", 5, "mg"), node("Text cut off at edge", null, null), node(42, 5, "mg"),
    ] }), META);
    expect(raw.ingredients.map((n) => n.name)).toEqual(["Zinc"]);
  });

  it("keeps a number only when it is one", () => {
    const raw = rawFromModelText(reply({ ingredients: [
      node("Zinc", "15", "mg"), node("Copper", 0, "mg"), node("Iron", -3, "mg"), node("Iodine", 150, "  "), node("Boron", 3, "mg", { confidence: 7, quantity_status: undefined }),
    ] }), META);
    expect(raw.ingredients.map((n) => n.amount)).toEqual([
      { value: null, unit: "mg" }, { value: null, unit: "mg" }, { value: null, unit: "mg" }, { value: 150, unit: null }, { value: 3, unit: "mg" },
    ]);
    expect(raw.ingredients[4]).toMatchObject({ confidence: 1, quantity_status: "unreadable" });
  });

  it("records a hash of the photo and the prompt version, never the photo", () => {
    const raw = rawFromModelText(reply({ ingredients: [node("Zinc", 15, "mg")] }), META);
    expect(raw.provenance).toEqual({ image_hash: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u), model: "test-model", prompt_version: PROMPT_VERSION });
    expect(JSON.stringify(raw)).not.toContain(IMAGE.imageBase64);
  });

  it("reads the serving line and the turn when they are given", () => {
    const raw = rawFromModelText(reply({ turn: 270, serving: { quantity: 2, unit: "Tablets" } }), META);
    expect(raw).toMatchObject({ turn: 270, serving: { quantity: 2, unit: "Tablets" } });
    expect(rawFromModelText(reply({ serving: "two tablets", turn: "sideways" }), META)).toMatchObject({ turn: 0 });
  });
});

describe("ModelLabelExtractor.read", () => {
  it("returns a schema-valid extraction and where each line was seen", async () => {
    const { extraction, evidence } = await new Canned(reply({
      turn: 90,
      serving: { quantity: 2, unit: "Tablets" },
      ingredients: [
        node("Folate", 667, "mcg", { amount_basis: "DFE" }),
        node("Vitamin B12", 25, "MCG"),
        node("Zinc", 15, "mg", { region: null }),
        node("Iron", 18, "mg", { region: [900, 0, 100, 40] }),
      ],
    })).read(IMAGE);

    expect(() => LabelExtraction.parse(extraction)).not.toThrow();
    expect(extraction.ingredients.map((n) => [n.amount.unit, n.amount_basis ?? null])).toEqual([["mcg", "DFE"], ["mcg", null], ["mg", null], ["mg", null]]);
    expect(evidence.turn).toBe(90);
    expect(evidence.serving).toEqual({ quantity: 2, unit: "tablet" });
    // A line the reader could not place, or placed inside-out, has no box.
    expect(Object.keys(evidence.boxes)).toEqual(["0", "1"]);
    expect(evidence.boxes["0"]).toEqual({ x: 0.1, y: 0.2, w: 0.8, h: expect.closeTo(0.04, 5) });
  });

  it("ignores a turn that is not a quarter turn, and a serving it cannot count", async () => {
    const { evidence } = await new Canned(reply({ turn: 45, serving: { quantity: -1, unit: null } })).read(IMAGE);
    expect(evidence).toEqual({ serving: { quantity: null, unit: null }, turn: 0, boxes: {} });
    expect((await new Canned(reply({})).read(IMAGE)).evidence.serving).toBeNull();
  });

  it("never passes on an amount for a blend member", async () => {
    const blend = node("Energy Blend", 500, "mg", {
      is_proprietary_blend: true,
      quantity_status: "proprietary_blend_total",
      children: [node("Guarana", 200, "mg", { quantity_status: "declared_exact" }), node("Taurine", null, null, { quantity_status: "included_in_parent_total_not_declared" })],
    });
    const { extraction } = await new Canned(reply({ ingredients: [blend] })).read(IMAGE);
    expect(extraction.ingredients[0]!.children.map((child) => child.amount.value)).toEqual([null, null]);
  });

  it("answers extract() with the same extraction", async () => {
    const reader = new Canned(reply({ ingredients: [node("Zinc", 15, "mg")] }));
    expect((await reader.extract(IMAGE)).ingredients.map((n) => n.name)).toEqual(["Zinc"]);
  });
});
