import { describe, it, expect } from "vitest";
import { SubstanceRegistryEntry } from "../schemas/registry";
import { productFixtures } from "../fixtures/products";
import type { IngredientNode } from "../schemas/ingredient";
import {
  curatedRegistry,
  buildRegistryIndex,
  lookupSubstance,
  normalizeKey,
  defaultRegistryIndex,
  matchIngredientName,
} from "./index";

describe("curated registry seed (§4.3)", () => {
  it("seeds the MVP target of ~150–250 entries", () => {
    expect(curatedRegistry.length).toBeGreaterThanOrEqual(150);
    expect(curatedRegistry.length).toBeLessThanOrEqual(250);
  });

  it("every entry satisfies the SubstanceRegistryEntry schema", () => {
    for (const entry of curatedRegistry) {
      const parsed = SubstanceRegistryEntry.safeParse(entry);
      expect(parsed.success, `${entry.normalized_name}: ${JSON.stringify(parsed.error?.issues)}`).toBe(
        true,
      );
    }
  });

  it("covers each registry kind with real entries", () => {
    const kinds = new Set(curatedRegistry.map((e) => e.kind));
    expect(kinds).toContain("rx_active");
    expect(kinds).toContain("otc_drug_active");
    expect(kinds).toContain("nutrient");
    expect(kinds).toContain("botanical");
    expect(kinds).toContain("excipient");
  });

  it("nutrient entries carry reference data; non-nutrients do not (§4.3)", () => {
    for (const entry of curatedRegistry) {
      if (entry.kind === "nutrient") {
        expect(entry.nutrient, `${entry.normalized_name} must carry nutrient data`).not.toBeNull();
      } else {
        expect(entry.nutrient, `${entry.normalized_name} must not carry nutrient data`).toBeNull();
      }
    }
  });

  it("default tiers follow the §4.2 kind defaults", () => {
    for (const entry of curatedRegistry) {
      switch (entry.kind) {
        case "rx_active":
          expect(entry.default_tier).toBe("rx");
          break;
        case "otc_drug_active":
          expect(entry.default_tier).toBe("notable");
          break;
        case "nutrient":
          expect(entry.default_tier).toBe("routine");
          break;
        case "excipient":
          expect(entry.default_tier).toBe("minor");
          break;
        case "botanical":
          expect(["notable", "minor"]).toContain(entry.default_tier);
          break;
        default:
          break;
      }
    }
  });
});

describe("buildRegistryIndex / lookupSubstance", () => {
  const index = buildRegistryIndex();

  it("resolves by normalized name and by alias, case-insensitively", () => {
    const byName = lookupSubstance(index, "vitamin d");
    expect(byName?.normalized_name).toBe("vitamin d");
    expect(lookupSubstance(index, "Cholecalciferol")?.normalized_name).toBe("vitamin d");
    expect(lookupSubstance(index, "  VITAMIN   D3 ")?.normalized_name).toBe("vitamin d");
  });

  it("returns null for unmatched substances and nullish input (§4.2 rule 7)", () => {
    expect(lookupSubstance(index, "unobtainium")).toBeNull();
    expect(lookupSubstance(index, null)).toBeNull();
    expect(lookupSubstance(index, undefined)).toBeNull();
  });

  it("rejects a seed with colliding names/aliases (determinism guard)", () => {
    const dup = [
      { ...curatedRegistry[0]! },
      { ...curatedRegistry[0]!, kind: "other" as const, default_tier: "minor" as const, nutrient: null },
    ];
    expect(() => buildRegistryIndex(dup)).toThrow(/collision/u);
  });

  it("exposes a prebuilt default index over the full seed", () => {
    expect(defaultRegistryIndex.entries.length).toBe(curatedRegistry.length);
    expect(lookupSubstance(defaultRegistryIndex, "metformin")?.kind).toBe("rx_active");
  });

  it("normalizeKey collapses case and whitespace", () => {
    expect(normalizeKey("  St.  John's   Wort ")).toBe("st. john's wort");
  });
});

describe("registry backs the product fixtures", () => {
  const index = buildRegistryIndex();

  it("resolves every non-null matched_registry_substance used in fixtures", () => {
    const unresolved: string[] = [];
    const visit = (node: IngredientNode) => {
      const name = node.matched_registry_substance;
      if (name !== null && lookupSubstance(index, name) === null) {
        unresolved.push(name);
      }
      node.children.forEach(visit);
    };
    for (const product of productFixtures) product.ingredients.forEach(visit);
    expect(unresolved).toEqual([]);
  });
});

describe("matchIngredientName", () => {
  it("matches label lines by exact name or alias, reading parentheticals, never fuzzily", () => {
    expect(matchIngredientName("Vitamin D3 (as cholecalciferol)")).toBe("vitamin d");
    expect(matchIngredientName("Magnesium (as magnesium glycinate)")).toBe("magnesium");
    expect(matchIngredientName("Vitamin K2 (as MK-7)")).toBe("vitamin k");
    expect(matchIngredientName("R-Lipoic Acid")).toBe("alpha-lipoic acid");
    expect(matchIngredientName("Benfotiamine")).toBe("benfotiamine");
    expect(matchIngredientName("Vitamin Dee")).toBeNull();
    expect(matchIngredientName("")).toBeNull();
  });
});
