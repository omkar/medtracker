import { describe, expect, it } from "vitest";
import { ConsumerMedicationBucket } from "@/lib/schemas";
import {
  curatedCatalog,
  medCatalog,
  normalizeQuery,
  parseQuery,
  parseSearch,
  releaseChoicesForSuggestion,
  resolveSuggestion,
  strengthChoices,
  catalogSuggestionFor,
  toConsumerBucket,
  variantKey,
  type MedSuggestion,
} from "./index";

/**
 * §5.1 consumer-bucket normalization. These are the authoritative behavioral
 * assertions for autocomplete; the add-flow e2e (e2e/add-flow.spec.ts) drives
 * the same rules through the UI.
 */

const bucketOf = (s: MedSuggestion[], release: string): MedSuggestion =>
  s.find((x) => x.release_bucket === release)!;

describe("parseQuery", () => {
  it("splits a trailing strength off the name and defaults a bare number to mg", () => {
    expect(parseQuery("metformin 500")).toEqual({
      name: "metformin",
      strength: { value: 500, unit: "mg" },
    });
  });

  it("honors an explicit unit", () => {
    expect(parseQuery("metformin 500 mg")).toEqual({
      name: "metformin",
      strength: { value: 500, unit: "mg" },
    });
  });

  it("returns no strength when the query is just a name", () => {
    expect(parseQuery("metformin")).toEqual({ name: "metformin", strength: null });
  });
});

describe("normalizeQuery — the four §5.1 metformin buckets", () => {
  const result = normalizeQuery("metformin 500");

  it("shows exactly four buckets, in §5.1 order", () => {
    expect(result).toHaveLength(4);
    expect(result.map((s) => s.release_bucket)).toEqual([
      "standard",
      "extended_release",
      "liquid",
      "unknown",
    ]);
  });

  it("1. Standard tablet — 'Metformin 500 mg tablet'", () => {
    const standard = bucketOf(result, "standard");
    expect(standard.display_name).toBe("Metformin 500 mg tablet");
    expect(standard.form_label).toBe("Standard tablet");
    expect(standard.user_needs_to_choose_release_profile).toBe(false);
  });

  it("2. Extended-release tablet — 'Metformin ER/XR 500 mg tablet'", () => {
    const er = bucketOf(result, "extended_release");
    expect(er.display_name).toBe("Metformin ER/XR 500 mg tablet");
    expect(er.form_label).toBe("Extended-release tablet");
    expect(er.hint).toBe(
      "Confirm the exact release type and directions on the product label or with a pharmacist.",
    );
  });

  it("3. Liquid — 'Metformin oral solution' (no strength in the name)", () => {
    const liquid = bucketOf(result, "liquid");
    expect(liquid.display_name).toBe("Metformin oral solution");
    expect(liquid.form_label).toBe("Liquid");
    expect(liquid.strength).toBeNull();
  });

  it("4. 'Not sure which one' — unknown release, needs a choice", () => {
    const unknown = bucketOf(result, "unknown");
    expect(unknown.display_name).toBe("Not sure which one");
    expect(unknown.form_label).toBe("");
    expect(unknown.user_needs_to_choose_release_profile).toBe(true);
    expect(unknown.is_unknown_option).toBe(true);
    // The parsed strength is still retained so the product records 500 mg.
    expect(unknown.strength).toEqual({ value: 500, unit: "mg" });
  });

  it("never surfaces a brand name when the query is a generic", () => {
    for (const s of result) {
      expect(s.matched_alias).toBeNull();
      expect(s.display_name.toLowerCase()).not.toContain("glucophage");
      expect(s.display_name.toLowerCase()).not.toContain("fortamet");
    }
  });

  it("renders only consumer buckets, never raw RxNorm strings", () => {
    for (const s of result) {
      expect(s.display_name).not.toMatch(/\brxnorm\b|\bcui\b|\d{5,}/iu);
    }
  });
});

describe("normalizeQuery — brand alias (glucophage)", () => {
  const result = normalizeQuery("glucophage");

  it("resolves the Glucophage brand to the metformin consumer buckets", () => {
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((s) => s.generic === "metformin")).toBe(true);
    // The consumer buckets, not the raw brand, are what render.
    expect(result.map((s) => s.release_bucket)).toEqual([
      "standard",
      "extended_release",
      "liquid",
      "unknown",
    ]);
  });

  it("records that the match came in via the brand alias", () => {
    expect(result.every((s) => s.matched_alias === "glucophage")).toBe(true);
  });
});

describe("normalizeQuery — general behavior", () => {
  it("returns nothing for an empty query", () => {
    expect(normalizeQuery("")).toEqual([]);
    expect(normalizeQuery("   ")).toEqual([]);
  });

  it("shows tablet buckets without a strength when none is typed", () => {
    const standard = bucketOf(normalizeQuery("metformin"), "standard");
    expect(standard.display_name).toBe("Metformin tablet");
  });
});

describe("toConsumerBucket — schema-valid output & rule-6 invariant", () => {
  it("produces a schema-valid bucket for a concrete variant", () => {
    const standard = bucketOf(normalizeQuery("metformin 500"), "standard");
    const bucket = toConsumerBucket(standard);
    expect(() => ConsumerMedicationBucket.parse(bucket)).not.toThrow();
    expect(bucket.release_bucket).toBe("standard");
    expect(bucket.user_needs_to_choose_release_profile).toBe(false);
  });

  it("keeps the needs-choice flag set while the release stays unknown (rule 6, §6)", () => {
    const unknown = bucketOf(normalizeQuery("metformin 500"), "unknown");
    const bucket = toConsumerBucket(unknown);
    expect(bucket.release_bucket).toBe("unknown");
    expect(bucket.user_needs_to_choose_release_profile).toBe(true);
    expect(() => ConsumerMedicationBucket.parse(bucket)).not.toThrow();
  });

  it("resolves the unknown option once the user answers the ER question", () => {
    const unknown = bucketOf(normalizeQuery("metformin 500"), "unknown");
    const resolvedSuggestion = resolveSuggestion(unknown, "extended_release");
    const resolved = toConsumerBucket(unknown, "extended_release");
    expect(resolvedSuggestion.display_name).toBe(
      "Metformin ER/XR 500 mg tablet",
    );
    expect(resolvedSuggestion.form).toBe("tablet");
    expect(resolved.display_name).toBe("Metformin ER/XR 500 mg tablet");
    expect(resolved.release_bucket).toBe("extended_release");
    expect(resolved.user_needs_to_choose_release_profile).toBe(false);
    expect(() => ConsumerMedicationBucket.parse(resolved)).not.toThrow();
  });

  it("builds standard identity when the unknown option is resolved as standard", () => {
    const unknown = bucketOf(normalizeQuery("metformin 500"), "unknown");
    const resolvedSuggestion = resolveSuggestion(unknown, "standard");
    const resolved = toConsumerBucket(unknown, "standard");
    expect(resolvedSuggestion.display_name).toBe("Metformin 500 mg tablet");
    expect(resolvedSuggestion.form).toBe("tablet");
    expect(resolved.display_name).toBe("Metformin 500 mg tablet");
  });

  it("keeps unsupported atorvastatin release selections unresolved", () => {
    const unknown = bucketOf(normalizeQuery("atorvastatin 20"), "unknown");
    expect(releaseChoicesForSuggestion(unknown)).toEqual([
      { label: "Standard tablet", release: "standard", key: "standard|tablet" },
      { label: "Not sure", release: "unknown", key: "unknown" },
    ]);

    const resolvedSuggestion = resolveSuggestion(unknown, "extended_release");
    const bucket = toConsumerBucket(unknown, "extended_release");
    expect(resolvedSuggestion.form).toBeNull();
    expect(resolvedSuggestion.release_bucket).toBe("unknown");
    expect(bucket.display_name).toBe("Atorvastatin 20 mg (release profile not set)");
    expect(bucket.release_bucket).toBe("unknown");
    expect(bucket.user_needs_to_choose_release_profile).toBe(true);
  });
});

describe("registry-backed search", () => {
  it("finds drugs without catalog variants by generic or brand, as the generic", () => {
    const eliquis = normalizeQuery("eliquis", curatedCatalog);
    expect(eliquis).toHaveLength(1);
    expect(eliquis[0]).toMatchObject({
      display_name: "Apixaban",
      kind: "rx",
      source: "registry",
      registry_name: "apixaban",
      release_bucket: "unknown",
      hint: "Brand name: Eliquis",
    });
    expect(normalizeQuery("tylenol", curatedCatalog)[0]).toMatchObject({ display_name: "Acetaminophen", kind: "otc_drug" });
  });

  it("finds supplements as typed and never repeats a catalog generic", () => {
    expect(normalizeQuery("vitamin d3 2000 iu", curatedCatalog)[0]).toMatchObject({
      display_name: "Vitamin D3",
      kind: "supplement",
      registry_name: "vitamin d",
    });
    expect(normalizeQuery("fish oil", curatedCatalog).map((s) => s.display_name)).toEqual(["Fish Oil"]);
    expect(normalizeQuery("metformin 500", curatedCatalog).filter((s) => s.source === "registry")).toEqual([]);
  });

  it("does not offer near-miss substances when something matches as typed", () => {
    const names = normalizeQuery("vitamin d", curatedCatalog).map((s) => s.display_name);
    expect(names).toEqual(["Vitamin D"]);
  });

  it("forgives a typo only when nothing matches, and says so", () => {
    const rows = normalizeQuery("metformn 500", curatedCatalog);
    expect(rows.map((s) => s.display_name)).toContain("Metformin 500 mg tablet");
    expect(rows[0]!.hint).toMatch(/Check the spelling/);
    expect(normalizeQuery("synthorid", curatedCatalog)[0]).toMatchObject({ display_name: "Levothyroxine" });
    expect(normalizeQuery("asp", curatedCatalog)).not.toContainEqual(expect.objectContaining({ hint: expect.stringMatching(/spelling/) }));
  });

  it("puts the release variant the query names first, keeping Not sure last", () => {
    const er = normalizeQuery("metformin er 750", curatedCatalog);
    expect(er[0]).toMatchObject({ release_bucket: "extended_release", display_name: "Metformin ER/XR 750 mg tablet" });
    expect(er.at(-1)!.is_unknown_option).toBe(true);
    expect(normalizeQuery("metformin 500", curatedCatalog)[0]!.release_bucket).toBe("standard");
  });
});

describe("parseSearch", () => {
  it("reports a release word and whether the unit was typed", () => {
    expect(parseSearch("Metformin XR 750")).toEqual({
      name: "metformin",
      strength: { value: 750, unit: "mg" },
      unitTyped: false,
      releaseHint: "extended_release",
    });
    expect(parseSearch("vitamin d3 2000 iu")).toMatchObject({ name: "vitamin d3", unitTyped: true, strength: { value: 2000, unit: "IU" } });
  });
});

describe("RxTerms-backed catalog", () => {
  it("offers release variants for drugs beyond the hand-written seed", () => {
    const rows = normalizeQuery("eliquis 5");
    expect(rows.map((s) => s.display_name)).toEqual(["Apixaban 5 mg tablet", "Not sure which one"]);
    expect(rows[0]).toMatchObject({ source: "catalog", matched_alias: "eliquis", release_bucket: "standard" });
  });

  it("keeps the hand-written entries and the metformin example exact", () => {
    expect(medCatalog.filter((entry) => entry.generic === "metformin")).toHaveLength(1);
    expect(medCatalog.slice(0, curatedCatalog.length).map((entry) => entry.generic)).toEqual(curatedCatalog.map((entry) => entry.generic));
    expect(normalizeQuery("metformin 500")).toHaveLength(4);
  });

  it("says when the form could be a tablet or a capsule instead of picking one", () => {
    // "50" with no unit is the 50 mcg the catalog lists, not 50 mg.
    const levo = normalizeQuery("synthroid 50");
    expect(levo[0]).toMatchObject({ display_name: "Levothyroxine 50 mcg tablet or capsule", release_bucket: "standard", strength: { value: 50, unit: "mcg" } });
    // A typed strength lands only on the forms sold in it: not on a topical foam.
    const minoxidil = normalizeQuery("minoxidil 2.5");
    expect(minoxidil.map((row) => row.display_name)).toEqual(["Minoxidil 2.5 mg tablet", "Minoxidil topical solution", "Minoxidil foam", "Minoxidil topical spray", "Not sure which one"]);
  });

  it("finds the catalog row an existing pick came from, so an edit keeps its one-tap strengths", () => {
    const picked = normalizeQuery("metformin er")[0]!;
    const product = { label_name: picked.display_name, consumer_medication_bucket: toConsumerBucket(picked), form: picked.form, source: "manual" as const };
    expect(catalogSuggestionFor(product)).toMatchObject({ generic: "metformin", release_bucket: "extended_release", form: "tablet", source: "catalog" });
    const narrowed = { ...product, form: "capsule", label_name: "Magnesium glycinate capsule",
      consumer_medication_bucket: { ...product.consumer_medication_bucket, display_name: "Magnesium glycinate capsule" } };
    expect(catalogSuggestionFor(narrowed)).toMatchObject({ generic: "magnesium glycinate", form: "capsule" });
    expect(catalogSuggestionFor({ ...product, label_name: "My own pill", consumer_medication_bucket: { ...product.consumer_medication_bucket, display_name: "My own pill" } })).toBeNull();
    expect(catalogSuggestionFor({ ...product, source: "extraction" })).toBeNull();
  });

  it("takes the curated registry's classification over the generated one", () => {
    expect(normalizeQuery("tylenol")[0]).toMatchObject({ generic: "acetaminophen", kind: "otc_drug" });
    expect(normalizeQuery("loratadine")[0]).toMatchObject({ kind: "otc_drug" });
  });

  it("shows at most five medications for a short query", () => {
    const generics = new Set(normalizeQuery("met").filter((s) => s.source === "catalog").map((s) => s.generic));
    expect(generics.size).toBeLessThanOrEqual(5);
  });

  it("only uses variants the confirmation sheet can resolve, one per release and form", () => {
    for (const entry of medCatalog) {
      const keys = entry.variants.map(variantKey);
      expect(new Set(keys).size).toBe(keys.length);
      expect(entry.variants.map((v) => v.release_bucket)).not.toContain("unknown");
    }
  });

  it("lists injected medications by device, with the amount in one device as the strength", () => {
    const repatha = normalizeQuery("repatha");
    expect(repatha.map((s) => s.display_name)).toEqual(["Evolocumab pen", "Evolocumab prefilled syringe", "Evolocumab cartridge", "Not sure which one"]);
    expect(repatha[0]).toMatchObject({ form: "pen", release_bucket: "standard", matched_alias: "repatha", kind: "rx" });
    // No oral form, so the "Not sure" question asks about the form, never the release.
    expect(releaseChoicesForSuggestion(repatha[3]!).map((c) => c.key)).toEqual(["standard|pen", "standard|prefilled syringe", "standard|cartridge"]);
    expect(strengthChoices("evolocumab", "standard", undefined, "pen")).toEqual([
      { label: "140 mg in 1 mL pen", form: "pen", value: 140, unit: "mg", per_quantity: 1, per_unit: "pen" },
    ]);
    const mounjaro = normalizeQuery("mounjaro");
    expect(mounjaro[0]).toMatchObject({ generic: "tirzepatide", form: "pen", source: "catalog" });
    expect(strengthChoices("tirzepatide", "standard", undefined, "pen")[1]).toMatchObject({ value: 5, unit: "mg", per_unit: "pen" });
    // A vial reads as its label does, and the bulk "4.17 mg/mL" rows are left out.
    expect(strengthChoices("tirzepatide", "standard", undefined, "vial")[0]).toMatchObject({ label: "2.5 mg in 0.5 mL vial", value: 2.5, unit: "mg", per_unit: "mL", per_quantity: 0.5 });
    expect(strengthChoices("tirzepatide", "standard", undefined, "vial").map((c) => c.label)).not.toContain("4.17 mg/mL vial");
  });

  it("reads patches and sprays as one unit each, and classes nutrients as supplements", () => {
    expect(strengthChoices("nicotine", "standard", undefined, "patch")[0]).toMatchObject({ value: 7, unit: "mg", per_unit: "patch", per_quantity: 1 });
    expect(normalizeQuery("magnesium glycinate")[0]).toMatchObject({ kind: "supplement", form: "tablet or capsule" });
    expect(normalizeQuery("atorvastatin").map((s) => s.display_name)).toEqual(["Atorvastatin tablet", "Not sure which one"]);
  });
});
