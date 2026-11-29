import type { SubstanceRegistryEntry } from "../schemas/registry";

/**
 * A minimal substance-registry seed used to exercise the schema and back the
 * product fixtures (§4.3). The full curated registry (~150–250 entries) is built
 * in lane 1.2; this is only what the 1.1 fixtures reference. No PHI (§8).
 */
export const registryFixtures: SubstanceRegistryEntry[] = [
  {
    normalized_name: "metformin",
    aliases: ["metformin hydrochloride", "glucophage"],
    kind: "rx_active",
    default_tier: "rx",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    nutrient: null,
  },
  {
    normalized_name: "tirzepatide",
    aliases: ["mounjaro", "zepbound"],
    kind: "rx_active",
    default_tier: "rx",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    nutrient: null,
  },
  {
    normalized_name: "st johns wort",
    aliases: ["hypericum perforatum", "st. john's wort"],
    kind: "botanical",
    default_tier: "notable",
    flags: { known_interactor: true, narrow_therapeutic_index: false },
    nutrient: null,
  },
  {
    normalized_name: "melatonin",
    aliases: [],
    kind: "botanical",
    default_tier: "notable",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    nutrient: null,
  },
  {
    normalized_name: "vitamin d",
    aliases: ["vitamin d3", "cholecalciferol"],
    kind: "nutrient",
    default_tier: "routine",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    nutrient: {
      dv: { amount: 20, unit: "mcg" },
      ul: { amount: 100, unit: "mcg" },
      // 40 IU = 1 mcg vitamin D (§5.3 worked example).
      unit_conversions: [{ from_unit: "IU", to_unit: "mcg", factor: 0.025 }],
    },
  },
  {
    normalized_name: "vitamin b12",
    aliases: ["cobalamin", "cyanocobalamin"],
    kind: "nutrient",
    default_tier: "routine",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    // B12 has no established UL — it can never elevate on dose alone (§4.2 rule 4).
    nutrient: { dv: { amount: 2.4, unit: "mcg" }, ul: null, unit_conversions: [] },
  },
  {
    normalized_name: "guar gum",
    aliases: [],
    kind: "excipient",
    default_tier: "minor",
    flags: { known_interactor: false, narrow_therapeutic_index: false },
    nutrient: null,
  },
];
