import { BLEND_CHILD_STATUS } from "@/lib/schemas";
import { matchIngredientName } from "@/lib/registry";
import type { RawExtraction } from "./types";

/**
 * Deterministic extraction fixtures (docs/PLAN.md §7 offline mode, §8 no-PHI).
 *
 * These are the synthetic labels the `FixtureLabelExtractor` returns when no
 * `ANTHROPIC_API_KEY` is set, so the whole extraction path runs offline. They
 * are realistic but entirely synthetic — no PHI, no real prescriptions (§8).
 * Timestamps and hashes are fixed literals so fixture output is byte-stable.
 */

const FIXED_TIMESTAMP = "2026-01-01T00:00:00.000Z";

/** A single-active Rx label: metformin 500 mg tablet. */
const metforminFixture: RawExtraction = {
  id: "extraction-fixture-metformin",
  extracted_at: FIXED_TIMESTAMP,
  overall_confidence: 0.94,
  provenance: {
    image_hash: "sha256:fixture-metformin",
    model: "fixture",
    prompt_version: "fixture-v1",
  },
  ingredients: [
    {
      name: "Metformin Hydrochloride",
      matched_registry_substance: "metformin",
      amount: { value: 500, unit: "mg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Metformin HCl 500 mg", has_source_evidence: true },
      confidence: 0.96,
      is_proprietary_blend: false,
      children: [],
    },
  ],
};

/**
 * A supplement with a proprietary blend: the blend total is declared, the
 * children are folded (null amounts) — the §6 rule-1/2 shape a clean label
 * already satisfies, so no flags are raised.
 */
const blendFixture: RawExtraction = {
  id: "extraction-fixture-blend",
  extracted_at: FIXED_TIMESTAMP,
  overall_confidence: 0.82,
  provenance: {
    image_hash: "sha256:fixture-blend",
    model: "fixture",
    prompt_version: "fixture-v1",
  },
  ingredients: [
    {
      name: "Calm Focus Proprietary Blend",
      matched_registry_substance: null,
      amount: { value: 750, unit: "mg" },
      quantity_status: "proprietary_blend_total",
      label_section: "active",
      provenance: {
        method: "seed_fixture",
        source_text: "Proprietary Blend 750 mg",
        has_source_evidence: true,
      },
      confidence: 0.8,
      is_proprietary_blend: true,
      children: [
        {
          name: "L-Theanine",
          matched_registry_substance: null,
          amount: { value: null, unit: null },
          quantity_status: BLEND_CHILD_STATUS,
          label_section: "active",
          provenance: { method: "seed_fixture", source_text: "L-Theanine", has_source_evidence: false },
          confidence: 0.78,
          is_proprietary_blend: false,
          children: [],
        },
        {
          name: "Melatonin",
          matched_registry_substance: "melatonin",
          amount: { value: null, unit: null },
          quantity_status: BLEND_CHILD_STATUS,
          label_section: "active",
          provenance: { method: "seed_fixture", source_text: "Melatonin", has_source_evidence: false },
          confidence: 0.79,
          is_proprietary_blend: false,
          children: [],
        },
      ],
    },
  ],
};

/**
 * A Centrum-class multivitamin: several declared micronutrient actives (so it
 * classifies as a multivitamin — §4.1 threshold) plus one proprietary blend
 * whose members are folded to null amounts. This is the canonical end-to-end
 * fixture: it exercises multivitamin placement, cross-product daily totals, the
 * fine-print ingredient detail, AND the hierarchical blend view all at once.
 * Entirely synthetic — a real product name, no PHI (§8).
 */
const centrumFixture: RawExtraction = {
  id: "extraction-fixture-centrum",
  extracted_at: FIXED_TIMESTAMP,
  overall_confidence: 0.88,
  provenance: {
    image_hash: "sha256:fixture-centrum",
    model: "fixture",
    prompt_version: "fixture-v1",
  },
  ingredients: [
    {
      name: "Vitamin D3 (as cholecalciferol)",
      matched_registry_substance: "vitamin d",
      amount: { value: 25, unit: "mcg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Vitamin D 25 mcg (1000 IU)", has_source_evidence: true },
      confidence: 0.92,
      is_proprietary_blend: false,
      children: [],
    },
    {
      name: "Vitamin C (as ascorbic acid)",
      matched_registry_substance: "vitamin c",
      amount: { value: 90, unit: "mg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Vitamin C 90 mg", has_source_evidence: true },
      confidence: 0.94,
      is_proprietary_blend: false,
      children: [],
    },
    {
      name: "Vitamin B12 (as cyanocobalamin)",
      matched_registry_substance: "vitamin b12",
      amount: { value: 9.6, unit: "mcg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Vitamin B12 9.6 mcg", has_source_evidence: true },
      confidence: 0.9,
      is_proprietary_blend: false,
      children: [],
    },
    {
      name: "Zinc (as zinc oxide)",
      matched_registry_substance: "zinc",
      amount: { value: 11, unit: "mg" },
      quantity_status: "declared_exact",
      label_section: "active",
      provenance: { method: "seed_fixture", source_text: "Zinc 11 mg", has_source_evidence: true },
      confidence: 0.89,
      is_proprietary_blend: false,
      children: [],
    },
    {
      name: "Lutein & Zeaxanthin Proprietary Blend",
      matched_registry_substance: null,
      amount: { value: 5, unit: "mg" },
      quantity_status: "proprietary_blend_total",
      label_section: "active",
      provenance: {
        method: "seed_fixture",
        source_text: "Lutein & Zeaxanthin Blend 5 mg",
        has_source_evidence: true,
      },
      confidence: 0.76,
      is_proprietary_blend: true,
      children: [
        {
          name: "Lutein",
          matched_registry_substance: null,
          amount: { value: null, unit: null },
          quantity_status: BLEND_CHILD_STATUS,
          label_section: "active",
          provenance: { method: "seed_fixture", source_text: "Lutein", has_source_evidence: false },
          confidence: 0.74,
          is_proprietary_blend: false,
          children: [],
        },
        {
          name: "Zeaxanthin",
          matched_registry_substance: null,
          amount: { value: null, unit: null },
          quantity_status: BLEND_CHILD_STATUS,
          label_section: "active",
          provenance: { method: "seed_fixture", source_text: "Zeaxanthin", has_source_evidence: false },
          confidence: 0.72,
          is_proprietary_blend: false,
          children: [],
        },
      ],
    },
  ],
};

/** One facts-panel line of the bottle-check fixture, placed down the photo in order. */
function bottleLine(
  index: number,
  name: string,
  value: number | null,
  unit: string | null,
  patch: Partial<RawExtraction["ingredients"][number]> = {},
): RawExtraction["ingredients"][number] {
  const top = 180 + index * 44;
  return {
    name,
    // Matched the way a live read is: this app's exact name-or-alias lookup.
    matched_registry_substance: matchIngredientName(name),
    amount: { value, unit },
    quantity_status: value === null ? "unreadable" : "declared_exact",
    label_section: "active",
    provenance: { method: "seed_fixture", source_text: value === null ? null : `${value.toLocaleString("en-US")} ${unit}`, has_source_evidence: value !== null },
    confidence: value === null ? 0.3 : 0.93,
    is_proprietary_blend: false,
    children: [],
    region: [120, top, 880, top + 40],
    ...patch,
  };
}

/**
 * A person's own photo of a Hair/Skin/Nails Ultra bottle, for the bottle check
 * (docs/CLINICAL_DATA.md, "Checking a label against the bottle"). It is a
 * later printing than the database label saved in `src/lib/labels/fixtures`:
 * biotin and zinc are lower, PABA is gone, vitamin D3 is new, and glare hides
 * the manganese amount. Each line carries where it sits in the photo, so the
 * comparison can show the line itself. Entirely synthetic (§8).
 */
const hsnBottleFixture: RawExtraction = {
  id: "extraction-fixture-hsn-bottle",
  extracted_at: FIXED_TIMESTAMP,
  overall_confidence: 0.9,
  provenance: {
    image_hash: "sha256:fixture-hsn-bottle",
    model: "fixture",
    prompt_version: "fixture-v1",
  },
  serving: { quantity: 2, unit: "capsules" },
  turn: 0,
  ingredients: [
    bottleLine(0, "Vitamin C (as ascorbic acid)", 250, "mg"),
    bottleLine(1, "Vitamin D3 (as cholecalciferol)", 25, "mcg", {
      provenance: { method: "seed_fixture", source_text: "25 mcg (1,000 IU)", has_source_evidence: true },
    }),
    bottleLine(2, "Niacin (as niacinamide)", 20, "mg"),
    bottleLine(3, "Folate (as Metafolin, L-5-MTHF)", 667, "mcg DFE", {
      provenance: { method: "seed_fixture", source_text: "667 mcg DFE", has_source_evidence: true },
    }),
    bottleLine(4, "Biotin", 5000, "mcg"),
    bottleLine(5, "Zinc (as zinc citrate)", 25, "mg"),
    bottleLine(6, "Copper (as copper glycinate)", 1, "mg"),
    bottleLine(7, "Manganese (as manganese citrate)", null, null),
    bottleLine(8, "Silica (from bamboo)", 30, "mg"),
    bottleLine(9, "BioCell Collagen", 500, "mg"),
    bottleLine(10, "Chondroitin Sulfate", 100, "mg"),
    bottleLine(11, "Hyaluronic Acid", 50, "mg"),
    bottleLine(12, "Grape (Vitis vinifera) extract", 140, "mg"),
    bottleLine(13, "CoQ10", 60, "mg"),
  ],
};

/** The fixture catalog, keyed by `ExtractionInput.fixtureKey`. */
export const extractionFixtures: Record<string, RawExtraction> = {
  metformin: metforminFixture,
  blend: blendFixture,
  centrum: centrumFixture,
  "hsn-bottle": hsnBottleFixture,
};

/** Fixture returned when no key is given — a representative single-active label. */
export const DEFAULT_FIXTURE_KEY = "metformin";
