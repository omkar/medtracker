import { describe, expect, it } from "vitest";
import { SubstanceRegistryEntry } from "./registry";
import { registryFixtures } from "../fixtures/registry";

describe("SubstanceRegistryEntry (§4.3)", () => {
  it("validates every registry fixture", () => {
    for (const entry of registryFixtures) {
      expect(SubstanceRegistryEntry.safeParse(entry).success).toBe(true);
    }
  });

  it("requires nutrient reference data for nutrient entries", () => {
    const bad = {
      normalized_name: "calcium",
      aliases: [],
      kind: "nutrient" as const,
      default_tier: "routine" as const,
      flags: { known_interactor: false, narrow_therapeutic_index: false },
      nutrient: null,
    };
    expect(SubstanceRegistryEntry.safeParse(bad).success).toBe(false);
  });

  it("rejects nutrient reference data on a non-nutrient entry", () => {
    const bad = {
      normalized_name: "aspirin",
      aliases: [],
      kind: "otc_drug_active" as const,
      default_tier: "notable" as const,
      flags: { known_interactor: false, narrow_therapeutic_index: false },
      nutrient: { dv: null, ul: null, unit_conversions: [] },
    };
    expect(SubstanceRegistryEntry.safeParse(bad).success).toBe(false);
  });
});
