import { describe, expect, it } from "vitest";
import type { IngredientNode, Product } from "@/lib/schemas";
import { Product as ProductSchema } from "@/lib/schemas";
import { FixtureLabelExtractor } from "@/lib/extraction";
import hsnUltra from "./fixtures/dsld-277703.json" with { type: "json" };
import type { DsldLabel } from "./dsld";
import { labelToDraft } from "./toProduct";
import {
  applyBottle,
  compareWithBottle,
  countChanges,
  defaultChoices,
  mergeReads,
  unsettled,
  type BottleReading,
  type Choice,
  type PhotoRead,
} from "./compare";

/**
 * A database label against the person's photos of their bottle (docs/
 * CLINICAL_DATA.md, "Checking a label against the bottle"). The first block
 * runs the saved Hair/Skin/Nails Ultra label against the synthetic photo of a
 * later printing; the rest pin one rule each.
 */

function line(name: string, value: number | null, unit: IngredientNode["amount"]["unit"], patch: Partial<IngredientNode> = {}): IngredientNode {
  return {
    name,
    matched_registry_substance: null,
    amount: { value, unit },
    quantity_status: value === null ? "not_declared" : "declared_exact",
    label_section: "active",
    provenance: { method: "label_database", source_text: null, has_source_evidence: false },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
    ...patch,
  };
}

const other = (name: string) => line(name, null, null, { label_section: "other" });

function reading(lines: IngredientNode[], serving: BottleReading["serving"] = null): BottleReading {
  return { serving, lines: lines.map((node) => ({ node, photo: 0, box: null })) };
}

function photo(lines: IngredientNode[], serving: PhotoRead["evidence"]["serving"] = null): PhotoRead {
  return {
    extraction: {
      id: "read",
      extracted_at: "2026-01-01T00:00:00.000Z",
      ingredients: lines,
      overall_confidence: 0.9,
      validation_flags: [],
      provenance: { image_hash: "sha256:test", model: "test", prompt_version: "test" },
    },
    evidence: { serving, turn: 0, boxes: Object.fromEntries(lines.map((_, i) => [String(i), { x: 0.1, y: i / 10, w: 0.8, h: 0.05 }])) },
  };
}

const label = (ingredients: IngredientNode[], serving: Product["serving"] = { quantity: 1, unit: "tablet" }) => ({ ingredients, serving });

describe("Hair/Skin/Nails Ultra: the 2022 database label against a later bottle", async () => {
  const product = labelToDraft(hsnUltra as unknown as DsldLabel, "hsn").product;
  const read = await new FixtureLabelExtractor().read({ imageBase64: "unused", mediaType: "image/jpeg", fixtureKey: "hsn-bottle" });
  const bottle = mergeReads([read]);
  const comparison = compareWithBottle(product, bottle);
  const kinds = comparison.differences.map((d) => `${d.kind}:${"label" in d && d.label && "name" in d.label ? d.label.name : "bottle" in d && "node" in d.bottle ? d.bottle.node.name : ""}`);

  it("reports only the lines that differ, most certain first", () => {
    expect(kinds).toEqual([
      "amount:Biotin",
      "amount:Zinc (as Zinc Citrate)",
      "added:Vitamin D3 (as cholecalciferol)",
      "missing:PABA",
      "unread:Manganese (as Manganese Citrate)",
    ]);
    expect(comparison).toMatchObject({ labelLines: 14, same: 10, partial: false });
  });

  it("pairs lines the two labels word differently", () => {
    // "Silica (from bamboo)" / "Silica (as Bamboo)", "CoQ10" / "CoQ10 (as CoQ10, sustained-release ...)".
    expect(kinds.join()).not.toMatch(/Silica|CoQ10|Collagen|Chondroitin|Hyaluronic|Grape/u);
  });

  it("shows where each differing line sits in the photo", () => {
    const biotin = comparison.differences.find((d) => d.id === "amount:3");
    expect(biotin).toMatchObject({ bottle: { photo: 0, box: { x: 0.12, w: 0.76 } } });
  });

  it("starts on the bottle's side where a photo shows the line, and on no side where none does", () => {
    const choices = defaultChoices(comparison);
    expect(choices).toEqual({ "amount:3": "bottle", "amount:4": "bottle", "added:1": "bottle" });
    // PABA is on the label and in no photo: gone, or out of frame? Only the person can say.
    expect(unsettled(comparison, choices).map((d) => d.id)).toEqual(["missing:8"]);
    expect(unsettled(comparison, { ...choices, "missing:8": "label" })).toEqual([]);
  });

  it("updates the product to the bottle, leaving what could not be read as the label has it", () => {
    const choices = { ...defaultChoices(comparison), "missing:8": "bottle" as const };
    expect(countChanges(comparison, choices)).toBe(4);
    const next = applyBottle(product, comparison, choices);
    const amount = (prefix: string) => next.ingredients.find((n) => n.name.startsWith(prefix))?.amount;

    expect(amount("Biotin")).toEqual({ value: 5000, unit: "mcg" });
    expect(amount("Zinc")).toEqual({ value: 25, unit: "mg" });
    expect(amount("Vitamin D3")).toEqual({ value: 25, unit: "mcg" });
    expect(amount("PABA")).toBeUndefined();
    // Glare hid the manganese amount: the label's 2 mg stays, never a guess.
    expect(amount("Manganese")).toEqual({ value: 2, unit: "mg" });

    // The new line joins the facts panel, ahead of the other-ingredients list.
    const sections = next.ingredients.map((n) => n.label_section);
    expect(sections.indexOf("other")).toBe(sections.lastIndexOf("active") + 1);
    expect(next.ingredients.findLast((n) => n.label_section === "active")?.name).toBe("Vitamin D3 (as cholecalciferol)");
    expect(next.ingredients.filter((n) => n.label_section === "other")).toEqual(product.ingredients.filter((n) => n.label_section === "other"));
    expect(() => ProductSchema.parse({ ...product, ...next })).not.toThrow();
  });

  it("a line taken from the bottle says it was read from the photo, and keeps its registry match", () => {
    const next = applyBottle(product, comparison, defaultChoices(comparison));
    const zinc = next.ingredients.find((n) => n.name.startsWith("Zinc"))!;
    expect(zinc).toMatchObject({ matched_registry_substance: "zinc", provenance: { source_text: "25 mg", has_source_evidence: true } });
  });

  it("keeps every line the person chose to keep", () => {
    const kept = Object.fromEntries(comparison.differences.map((d) => [d.id, "label" as const]));
    expect(countChanges(comparison, kept)).toBe(0);
    expect(applyBottle(product, comparison, kept)).toEqual({ serving: product.serving, ingredients: product.ingredients });
  });
});

describe("compareWithBottle: amounts", () => {
  it("treats the same amount in another mass unit as the same", () => {
    const comparison = compareWithBottle(label([line("Biotin", 5, "mg")]), reading([line("Biotin", 5000, "mcg")]));
    expect(comparison).toMatchObject({ differences: [], same: 1 });
  });

  it("converts a nutrient's own units: vitamin D 1,000 IU is 25 mcg", () => {
    const d = (value: number, unit: "IU" | "mcg") => line("Vitamin D", value, unit, { matched_registry_substance: "vitamin d" });
    expect(compareWithBottle(label([d(1000, "IU")]), reading([d(25, "mcg")])).differences).toEqual([]);
    expect(compareWithBottle(label([d(1000, "IU")]), reading([d(50, "mcg")])).differences.map((x) => x.kind)).toEqual(["amount"]);
  });

  it("never converts between units it has no factor for", () => {
    const comparison = compareWithBottle(label([line("Lutein", 1000, "IU")]), reading([line("Lutein", 25, "mcg")]));
    expect(comparison.differences.map((d) => d.kind)).toEqual(["amount"]);
  });

  it("treats the same number on a different basis as a different amount", () => {
    const folate = (basis: IngredientNode["amount_basis"]) => line("Folate", 400, "mcg", { amount_basis: basis });
    expect(compareWithBottle(label([folate("DFE")]), reading([folate(null)])).differences.map((d) => d.kind)).toEqual(["amount"]);
    expect(compareWithBottle(label([folate("DFE")]), reading([folate("DFE")])).differences).toEqual([]);
  });

  it("does not take an unsure read for a difference", () => {
    const unsure = line("Zinc", 15, "mg", { confidence: 0.4 });
    const unreadable = line("Iron", null, null, { quantity_status: "unreadable", confidence: 0.3 });
    const comparison = compareWithBottle(label([line("Zinc", 30, "mg"), line("Iron", 18, "mg")]), reading([unsure, unreadable]));
    expect(comparison.differences.map((d) => d.kind)).toEqual(["unread", "unread"]);
    expect(defaultChoices(comparison)).toEqual({});
    // Nothing the person could choose applies an unread line.
    const forced = Object.fromEntries(comparison.differences.map((d) => [d.id, "bottle" as const]));
    expect(applyBottle(label([line("Zinc", 30, "mg"), line("Iron", 18, "mg")]), comparison, forced).ingredients.map((n) => n.amount.value)).toEqual([30, 18]);
  });

  it("agrees when neither label states an amount", () => {
    expect(compareWithBottle(label([line("Boron", null, null)]), reading([line("Boron", null, null)])).differences).toEqual([]);
  });
});

describe("compareWithBottle: which lines are the same ingredient", () => {
  it("pairs by registry substance when the wording differs", () => {
    const comparison = compareWithBottle(
      label([line("Vitamin B12 (as Methylcobalamin)", 100, "mcg", { matched_registry_substance: "vitamin b12" })]),
      reading([line("Cobalamin", 100, "mcg", { matched_registry_substance: "vitamin b12" })]),
    );
    expect(comparison.differences).toEqual([]);
  });

  it("does not guess between two lines a loose name could mean", () => {
    const comparison = compareWithBottle(
      label([line("Magnesium", 100, "mg")]),
      reading([line("Magnesium Citrate Complex", 60, "mg"), line("Magnesium Oxide Complex", 40, "mg")]),
    );
    expect(comparison.differences.map((d) => d.kind)).toEqual(["added", "added", "missing"]);
  });

  it("never pairs two different ingredients", () => {
    const comparison = compareWithBottle(label([line("Vitamin A", 900, "mcg")]), reading([line("Vitamin C", 900, "mcg")]));
    expect(comparison.differences.map((d) => d.kind)).toEqual(["added", "missing"]);
  });
});

describe("compareWithBottle: serving, other ingredients and partial photos", () => {
  it("reports a different serving size first, since every amount is per serving", () => {
    const comparison = compareWithBottle(
      label([line("Calcium", 500, "mg"), line("Zinc", 10, "mg")], { quantity: 2, unit: "tablet" }),
      reading([line("Calcium", 500, "mg"), line("Zinc", 15, "mg")], { quantity: 1, unit: "tablet" }),
    );
    expect(comparison.differences.map((d) => d.kind)).toEqual(["serving", "amount"]);
    const next = applyBottle(label([line("Calcium", 500, "mg"), line("Zinc", 10, "mg")], { quantity: 2, unit: "tablet" }), comparison, defaultChoices(comparison));
    expect(next.serving).toEqual({ quantity: 1, unit: "tablet" });
  });

  it("says nothing about a serving the photos do not show", () => {
    const comparison = compareWithBottle(label([line("Calcium", 500, "mg")]), reading([line("Calcium", 500, "mg")], { quantity: null, unit: null }));
    expect(comparison.differences).toEqual([]);
  });

  it("compares the other-ingredients lists name by name, and only when a photo shows one", () => {
    const product = label([line("Calcium", 500, "mg"), other("Cellulose"), other("Stearic Acid")]);
    expect(compareWithBottle(product, reading([line("Calcium", 500, "mg")])).differences).toEqual([]);
    expect(compareWithBottle(product, reading([line("Calcium", 500, "mg"), other("stearic acid"), other("Cellulose")])).differences).toEqual([]);

    // One name is new on the bottle and one of the label's is not in the photo: two separate questions.
    const changed = reading([line("Calcium", 500, "mg"), other("Cellulose"), other("Titanium Dioxide")]);
    const comparison = compareWithBottle(product, changed);
    expect(comparison.differences).toEqual([
      { kind: "other_added", id: "other:added", bottle: [other("Titanium Dioxide")] },
      { kind: "other_unseen", id: "other:unseen", indexes: [2], label: [other("Stearic Acid")] },
    ]);
    // What the bottle adds is added; what the photo does not show is kept until the person says it is gone.
    expect(defaultChoices(comparison)).toEqual({ "other:added": "bottle", "other:unseen": "label" });
    expect(unsettled(comparison, defaultChoices(comparison))).toEqual([]);
    const names = (choices: Record<string, Choice>) => applyBottle(product, comparison, choices).ingredients.map((n) => n.name);
    expect(names(defaultChoices(comparison))).toEqual(["Calcium", "Cellulose", "Stearic Acid", "Titanium Dioxide"]);
    expect(names({ "other:added": "bottle", "other:unseen": "bottle" })).toEqual(["Calcium", "Cellulose", "Titanium Dioxide"]);
    expect(names({ "other:added": "label", "other:unseen": "label" })).toEqual(["Calcium", "Cellulose", "Stearic Acid"]);
    expect(countChanges(comparison, defaultChoices(comparison))).toBe(1);
  });

  it("does not call a reworded other ingredient a difference", () => {
    // A bottle abbreviates and pluralises where a database label spells out.
    const product = label([line("Vitamin C", 135, "mg"), other("Ascorbic Acid (Vitamin C)"), other("Medium Chain Triglyceride"), other("Cellulose"), other("yellow 6 lake"), other("Potato Starch")]);
    const bottle = reading([line("Vitamin C", 135, "mg"), other("Yellow 6 Lake"), other("Ascorbic Acid (Vit. C)"), other("Medium-Chain Triglycerides"), other("Cellulose (Plant Origin)"), other("Organic Potato Starches")]);
    expect(compareWithBottle(product, bottle).differences).toEqual([]);
    // The same name read from two overlapping photos is still one name, and is not "new".
    const twice = reading([line("Vitamin C", 135, "mg"), other("Cellulose"), other("Cellulose (Plant Origin)"), other("Ascorbic Acid (Vit. C)"), other("Medium-Chain Triglycerides"), other("Yellow 6 Lake"), other("Potato Starch")]);
    expect(compareWithBottle(product, twice).differences).toEqual([]);
    // Two different salts of one mineral are still two ingredients.
    const salts = compareWithBottle(label([line("Calcium", 500, "mg"), other("Calcium Carbonate")]), reading([line("Calcium", 500, "mg"), other("Calcium Citrate")]));
    expect(salts.differences.map((d) => d.kind)).toEqual(["other_added", "other_unseen"]);
  });

  it("keeps the label's other ingredients when a photo of a round bottle cuts the list off", () => {
    // The photo shows five of the nine; the other four run around the side of the bottle.
    const all = ["Cellulose Gel", "Dibasic Calcium Phosphate", "Croscarmellose Sodium", "Hypromellose", "Color added", "Magnesium Stearate", "Polyethylene Glycol", "Triethyl Citrate", "Polysorbate 80"];
    const product = label([line("Iron", 65, "mg"), ...all.map(other)]);
    const bottle = reading([line("Iron", 65, "mg"), ...["Cellulose Gel", "Hypromellose", "Color Added", "Magnesium Stearate", "Polysorbate 80"].map(other)]);
    const comparison = compareWithBottle(product, bottle);
    expect(comparison.differences.map((d) => d.kind)).toEqual(["other_unseen"]);
    expect(comparison.differences[0]).toMatchObject({ indexes: [2, 3, 7, 8], label: ["Dibasic Calcium Phosphate", "Croscarmellose Sodium", "Polyethylene Glycol", "Triethyl Citrate"].map(other) });
    // Nothing changes unless the person says those four are gone from their bottle.
    expect(countChanges(comparison, defaultChoices(comparison))).toBe(0);
    expect(applyBottle(product, comparison, defaultChoices(comparison))).toEqual({ serving: product.serving, ingredients: product.ingredients });
    expect(applyBottle(product, comparison, { "other:unseen": "bottle" }).ingredients.map((n) => n.name))
      .toEqual(["Iron", "Cellulose Gel", "Hypromellose", "Color added", "Magnesium Stearate", "Polysorbate 80"]);
  });

  it("says the photos look partial when most of the label is not in them", () => {
    const names = ["Calcium", "Iron", "Zinc", "Copper", "Iodine"];
    const product = label(names.map((name) => line(name, 10, "mg")));
    expect(compareWithBottle(product, reading([line("Calcium", 10, "mg"), line("Iron", 10, "mg")])).partial).toBe(true);
    expect(compareWithBottle(product, reading(names.slice(0, 4).map((name) => line(name, 10, "mg")))).partial).toBe(false);
  });
});

describe("mergeReads: several photos of one bottle", () => {
  it("keeps a line two photos show once, from the photo that read its amount", () => {
    const glare = line("Zinc", null, null, { quantity_status: "unreadable", confidence: 0.3 });
    const merged = mergeReads([
      photo([line("Calcium", 500, "mg"), glare]),
      photo([line("Zinc", 15, "mg", { confidence: 0.9 }), line("Copper", 2, "mg")]),
    ]);
    expect(merged.lines.map((l) => [l.node.name, l.node.amount.value, l.photo])).toEqual([["Calcium", 500, 0], ["Zinc", 15, 1], ["Copper", 2, 1]]);
    expect(merged.lines[1]!.box).toEqual({ x: 0.1, y: 0, w: 0.8, h: 0.05 });
  });

  it("keeps the surer of two reads of the same line", () => {
    const merged = mergeReads([photo([line("Zinc", 15, "mg", { confidence: 0.95 })]), photo([line("Zinc", 18, "mg", { confidence: 0.7 })])]);
    expect(merged.lines.map((l) => l.node.amount.value)).toEqual([15]);
  });

  it("keeps two lines of one photo that share a name", () => {
    const merged = mergeReads([photo([line("Vitamin K", 50, "mcg"), line("Vitamin K", 30, "mcg")])]);
    expect(merged.lines).toHaveLength(2);
  });

  it("takes the serving from whichever photo shows it", () => {
    const merged = mergeReads([
      photo([line("Zinc", 15, "mg")], { quantity: null, unit: null }),
      photo([line("Copper", 2, "mg")], { quantity: 2, unit: "tablet" }),
    ]);
    expect(merged.serving).toEqual({ quantity: 2, unit: "tablet" });
    expect(mergeReads([]).serving).toBeNull();
  });
});
