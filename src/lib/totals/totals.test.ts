import { describe, it, expect } from "vitest";
import { Product } from "../schemas/product";
import { Regimen } from "../schemas/regimen";
import type { AmountUnit, QuantityStatus, ScheduleKind } from "../schemas/enums";
import type { IngredientNode } from "../schemas/ingredient";
import { centrumSilver, proprietaryBlendSupplement } from "../fixtures/products";
import { buildRegistryIndex } from "../registry/index";
import { combinedAcrossProducts, combinesAcrossProducts, computeDailyTotals } from "./totals";
import { dosesPerDay, hasDaysOff, servingsOnDayTaken, servingsPerDay, timesOnDayTaken, timesPerDay } from "./schedule";
import { formatNumber, substanceDisplayName } from "./format";

const index = buildRegistryIndex();

// --- tiny builders -----------------------------------------------------------

function activeNode(
  name: string,
  matched: string | null,
  value: number | null,
  unit: AmountUnit | null,
  status: QuantityStatus = "declared_exact",
): IngredientNode {
  return {
    name,
    matched_registry_substance: matched,
    amount: { value, unit },
    quantity_status: status,
    label_section: "active",
    provenance: { method: "seed_fixture", source_text: name, has_source_evidence: value !== null },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}

function mkProduct(id: string, ingredients: IngredientNode[]): Product {
  return Product.parse({ facts_confirmed: true,
    id,
    label_name: id,
    kind: "supplement",
    form: "tablet",
    source: "manual",
    consumer_medication_bucket: { display_name: id, release_bucket: "standard", confidence: 1 },
    ingredients,
  });
}

function daily(product_id: string, dose_quantity = 1, schedule: ScheduleKind = "daily"): Regimen {
  return Regimen.parse({ confirmed: true, prn: false, product_id, dose_quantity, dose_unit: "tablet", schedule });
}

// --- fixtures for the scenarios ---------------------------------------------

const d3softgel = mkProduct("fx-d3-2000", [activeNode("Vitamin D3", "vitamin d", 2000, "IU")]);
const d3drops = mkProduct("fx-d3-drops", [activeNode("Vitamin D3 drops", "vitamin d", 1000, "IU")]);

describe("§5.3 multi-product vitamin D sum", () => {
  it("keeps both vitamin D sources visible without a recorded serving basis", () => {
    const totals = computeDailyTotals([centrumSilver, d3softgel], [daily("fx-centrum-silver"), daily("fx-d3-2000")], index);
    const vitD = totals.find((t) => t.substance === "vitamin d");
    expect(vitD?.combined).toBeNull();
    expect(vitD?.completeness).toBe("partial_unknown");
    expect(vitD?.multiSource).toBe(true);
    expect(vitD?.productCount).toBe(2);
    expect(vitD?.aboveUl).toBe(false);
  });

  it("does not treat twice daily as proof of a label serving basis", () => {
    const totals = computeDailyTotals([d3drops], [daily("fx-d3-drops", 1, "twice_daily")], index);
    const vitD = totals.find((t) => t.substance === "vitamin d");
    expect(vitD?.combined).toBeNull();
  });
});

describe("§5.3 above-UL flag renders with citation text", () => {
  it("does not manufacture an above-UL flag without a serving basis", () => {
    const totals = computeDailyTotals(
      [centrumSilver, d3softgel, d3drops],
      [daily("fx-centrum-silver"), daily("fx-d3-2000"), daily("fx-d3-drops", 5, "daily")],
      index,
    );
    const vitD = totals.find((t) => t.substance === "vitamin d");
    expect(vitD?.combined).toBeNull();
    expect(vitD?.aboveUl).toBe(false);
    expect(vitD?.aboveUlReference).toBeNull();
    expect(vitD?.aboveUlNote).toBeNull();
  });

  it("never flags a UL-less nutrient no matter the dose (B12)", () => {
    const b12 = mkProduct("fx-b12-mega", [activeNode("B12", "vitamin b12", 5000, "mcg")]);
    const totals = computeDailyTotals([b12], [daily("fx-b12-mega")], index);
    const entry = totals.find((t) => t.substance === "vitamin b12");
    expect(entry?.aboveUl).toBe(false);
    expect(entry?.aboveUlNote).toBeNull();
  });
});

describe("§5.3 blend / not-declared honesty — '≥ X + unquantified'", () => {
  // Product B folds magnesium into a proprietary blend (unquantified child).
  const blendProduct = Product.parse({ facts_confirmed: true,
    id: "fx-mag-blend",
    label_name: "Mag Blend",
    kind: "supplement",
    form: "capsule",
    source: "manual",
    consumer_medication_bucket: { display_name: "Mag Blend", release_bucket: "standard", confidence: 1 },
    ingredients: [
      {
        name: "Mineral Proprietary Blend",
        matched_registry_substance: null,
        amount: { value: 500, unit: "mg" },
        quantity_status: "proprietary_blend_total",
        label_section: "active",
        provenance: { method: "seed_fixture", source_text: "blend 500 mg", has_source_evidence: true },
        confidence: 1,
        is_proprietary_blend: true,
        children: [
          {
            name: "Magnesium (as oxide)",
            matched_registry_substance: "magnesium",
            amount: { value: null, unit: null },
            quantity_status: "included_in_parent_total_not_declared",
            label_section: "active",
            provenance: { method: "seed_fixture", source_text: "magnesium", has_source_evidence: false },
            confidence: 1,
            is_proprietary_blend: false,
            children: [],
          },
        ],
      },
    ],
  });
  const magExact = mkProduct("fx-mag-exact", [activeNode("Magnesium", "magnesium", 200, "mg")]);

  it("keeps blend and declared label amounts unquantified without a serving basis", () => {
    const totals = computeDailyTotals(
      [magExact, blendProduct],
      [daily("fx-mag-exact"), daily("fx-mag-blend")],
      index,
    );
    const mag = totals.find((t) => t.substance === "magnesium");
    expect(mag?.combined).toBeNull();
    expect(mag?.completeness).toBe("partial_unknown");
    expect(mag?.unquantifiedSources).toEqual(["fx-mag-exact", "fx-mag-blend"]);
    expect(mag?.display).toContain("daily amount not quantifiable");
  });
});

describe("§5.3 notable substance with nothing quantifiable", () => {
  it("surfaces St. John's Wort from a blend as 'included, daily amount not quantifiable'", () => {
    const totals = computeDailyTotals(
      [proprietaryBlendSupplement],
      [Regimen.parse({ product_id: "fx-sleep-blend", dose_quantity: 1, dose_unit: "capsule", schedule: "as_needed", prn: true })],
      index,
    );
    const sjw = totals.find((t) => t.substance === "st johns wort");
    expect(sjw).toBeDefined();
    expect(sjw?.combined).toBeNull();
    expect(sjw?.display).toContain("included, daily amount not quantifiable");
  });
});

describe("§5.3 units that cannot be combined show side-by-side subtotals", () => {
  it("does not create subtotals from mg or mEq label amounts without a basis", () => {
    const magMg = mkProduct("fx-mag-mg", [activeNode("Magnesium", "magnesium", 200, "mg")]);
    const magMeq = mkProduct("fx-mag-meq", [activeNode("Magnesium", "magnesium", 10, "mEq")]);
    const totals = computeDailyTotals([magMg, magMeq], [daily("fx-mag-mg"), daily("fx-mag-meq")], index);
    const mag = totals.find((t) => t.substance === "magnesium");
    expect(mag?.combined).toBeNull();
    expect(mag?.completeness).toBe("partial_unknown");
    expect(mag?.subtotals).toEqual([]);
    expect(mag?.unquantifiedSources).toEqual(["fx-mag-mg", "fx-mag-meq"]);
  });
});

describe("§5.3 excipients and minor ingredients are excluded from totals", () => {
  it("does not total guar gum or other fine-print ingredients", () => {
    const totals = computeDailyTotals([centrumSilver], [daily("fx-centrum-silver")], index);
    expect(totals.some((t) => t.substance === "guar gum")).toBe(false);
    expect(totals.some((t) => t.substance === "cellulose")).toBe(false);
    // But the micronutrients ARE totalled.
    expect(totals.some((t) => t.substance === "vitamin d")).toBe(true);
  });

  it("orders results deterministically and is a pure function", () => {
    const a = computeDailyTotals([centrumSilver, d3softgel], [daily("fx-centrum-silver"), daily("fx-d3-2000")], index);
    const b = computeDailyTotals([centrumSilver, d3softgel], [daily("fx-centrum-silver"), daily("fx-d3-2000")], index);
    expect(a).toEqual(b);
    const names = a.map((t) => t.substance);
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
  });
});

describe("schedule weighting + formatting helpers", () => {
  it("maps schedules to definite or uncertain daily cadence", () => {
    expect(timesPerDay("daily")).toBe(1);
    expect(timesPerDay("twice_daily")).toBe(2);
    expect(timesPerDay("three_times_daily")).toBe(3);
    expect(timesPerDay("four_times_daily")).toBe(4);
    expect(timesPerDay("weekly")).toBeCloseTo(1 / 7);
    expect(timesPerDay("as_needed")).toBeNull();
    expect(timesPerDay("custom_note")).toBeNull();
    expect(dosesPerDay(daily("p", 2, "twice_daily"), "tablet")).toBe(4);
    expect(dosesPerDay(daily("p", 2, "twice_daily"))).toBeNull();
    expect(dosesPerDay(daily("p"), "capsule")).toBeNull();
    expect(dosesPerDay(Regimen.parse({ product_id: "p", dose_quantity: 1, dose_unit: "cap", schedule: "as_needed", prn: true }))).toBeNull();
  });

  it("formats numbers with thousands separators, trimming trailing zeros", () => {
    expect(formatNumber(3000)).toBe("3,000");
    expect(formatNumber(4000)).toBe("4,000");
    expect(formatNumber(75)).toBe("75");
    expect(formatNumber(112.5)).toBe("112.5");
    expect(formatNumber(1234567)).toBe("1,234,567");
  });
});


describe("schedules with days off: an average and a day taken, never one for the other", () => {
  const tablet = (product: Product) => ({ ...product, serving: { quantity: 1, unit: "tablet" } });
  const iron65 = tablet(mkProduct("Iron 65", [activeNode("Iron (as ferrous sulfate)", "iron", 65, "mg")]));
  const multi = tablet(mkProduct("Multi", [activeNode("Iron", "iron", 18, "mg"), activeNode("Vitamin D3", "vitamin d", 25, "mcg")]));

  it("counts every other day and times a week as definite schedules", () => {
    expect(timesPerDay("every_other_day")).toBe(1 / 2);
    expect(timesPerDay("twice_weekly")).toBeCloseTo(2 / 7);
    expect(timesPerDay("three_times_weekly")).toBeCloseTo(3 / 7);
    for (const schedule of ["every_other_day", "twice_weekly", "three_times_weekly", "weekly", "every_two_weeks", "monthly"] as const) {
      expect(hasDaysOff(schedule)).toBe(true);
      expect(timesOnDayTaken(schedule)).toBe(1);
    }
    for (const schedule of ["daily", "twice_daily", "three_times_daily", "four_times_daily"] as const) {
      expect(hasDaysOff(schedule)).toBe(false);
      expect(timesOnDayTaken(schedule)).toBe(timesPerDay(schedule));
    }
    // No fixed cadence: neither figure exists.
    for (const schedule of ["as_needed", "custom_note", null] as const) {
      expect(hasDaysOff(schedule)).toBe(false);
      expect(timesOnDayTaken(schedule)).toBeNull();
    }
  });

  it("scales by label servings for both figures", () => {
    const twoEveryOtherDay = daily("p", 2, "every_other_day");
    expect(servingsPerDay(twoEveryOtherDay, { quantity: 1, unit: "tablet" })).toBe(1);
    expect(servingsOnDayTaken(twoEveryOtherDay, { quantity: 1, unit: "tablet" })).toBe(2);
    expect(servingsOnDayTaken(twoEveryOtherDay, { quantity: 2, unit: "tablet" })).toBe(1);
    expect(servingsOnDayTaken(twoEveryOtherDay, { quantity: 1, unit: "capsule" })).toBeNull();
    expect(servingsOnDayTaken({ ...twoEveryOtherDay, confirmed: false }, { quantity: 1, unit: "tablet" })).toBeNull();
    expect(servingsOnDayTaken(daily("p", 1, "twice_daily"), { quantity: 1, unit: "tablet" })).toBe(2);
  });

  it("states a tablet every other day as its average and as the day it is taken", () => {
    const [iron] = computeDailyTotals([iron65], [daily("Iron 65", 1, "every_other_day")], index);
    expect(iron).toMatchObject({ combined: { amount: 32.5, unit: "mg" }, peak: { amount: 65, unit: "mg" }, completeness: "exact" });
    expect(iron!.display).toBe("32.5 mg on average, up to 65 mg on days taken");
    expect(iron!.sources[0]).toMatchObject({ amount: { value: 32.5, unit: "mg" }, note: "on average (65 mg every other day)" });
  });

  it("says nothing about days taken when everything is taken every day", () => {
    const [iron] = computeDailyTotals([iron65, multi], [daily("Iron 65"), daily("Multi", 1, "twice_daily")], index).filter((t) => t.substance === "iron");
    expect(iron).toMatchObject({ combined: { amount: 101, unit: "mg" }, peak: null });
    expect(iron!.display).toBe("101 mg · in 2 products");
    expect(iron!.sources.map((s) => s.note)).toEqual([null, null]);
    expect(iron!.aboveUlNote).toBe("Total exceeds NIH upper intake level (45 mg) — worth mentioning to your clinician.");
  });

  it("adds a daily product to one with days off: average for the total, the most in one day beside it", () => {
    const [iron] = combinedAcrossProducts([multi, iron65], [daily("Multi"), daily("Iron 65", 1, "every_other_day")], index).filter((t) => t.substance === "iron");
    expect(iron).toMatchObject({ combined: { amount: 50.5, unit: "mg" }, peak: { amount: 83, unit: "mg" } });
    expect(iron!.display).toBe("50.5 mg on average, up to 83 mg on days taken");
    expect(iron!.sources.map((s) => [s.productName, s.amount?.value, s.note])).toEqual([
      ["Multi", 18, null],
      ["Iron 65", 32.5, "on average (65 mg every other day)"],
    ]);
  });

  it("checks the upper intake level against both figures and says which reached it", () => {
    const everyOtherDay = daily("Iron 65", 1, "every_other_day");
    // 32.5 mg a day on average is under iron's 45 mg; the 65 mg day is not.
    const [alone] = combinedAcrossProducts([iron65], [everyOtherDay], index);
    expect(alone).toMatchObject({ substance: "iron", aboveUl: true, aboveUlReference: { amount: 45, unit: "mg" } });
    expect(alone!.aboveUlNote).toBe("Amount on days taken exceeds NIH upper intake level (45 mg); the daily average does not — worth mentioning to your clinician.");
    // With the multivitamin the average itself is over.
    const [both] = combinedAcrossProducts([multi, iron65], [daily("Multi"), everyOtherDay], index).filter((t) => t.substance === "iron");
    expect(both!.aboveUlNote).toBe("Daily average exceeds NIH upper intake level (45 mg) — worth mentioning to your clinician.");
    // Under on both: no note, and a single product is not a combined row.
    const low = tablet(mkProduct("Iron 18", [activeNode("Iron", "iron", 18, "mg")]));
    expect(combinedAcrossProducts([low], [daily("Iron 18", 1, "twice_weekly")], index)).toEqual([]);
    expect(computeDailyTotals([low], [daily("Iron 18", 1, "twice_weekly")], index)[0]).toMatchObject({ aboveUl: false, aboveUlNote: null });
  });

  it("reads a two-unit nutrient in both units for both figures", () => {
    const [vitD] = computeDailyTotals([multi], [daily("Multi", 1, "every_other_day")], index).filter((t) => t.substance === "vitamin d");
    expect(vitD!.display).toBe("12.5 mcg (500 IU) on average, up to 25 mcg (1,000 IU) on days taken");
  });

  it("keeps the floor wording when another product's amount is not counted", () => {
    const blend = tablet(mkProduct("Blend", [activeNode("Iron", "iron", null, null, "not_declared")]));
    const [iron] = combinedAcrossProducts([iron65, blend], [daily("Iron 65", 1, "three_times_weekly"), daily("Blend")], index);
    expect(iron!.completeness).toBe("partial_unknown");
    expect(iron!.display).toBe("≥ 27.86 mg on average, up to 65 mg on days taken + unquantified amounts in 1 product");
    expect(iron!.sources.map((s) => s.note)).toEqual(["on average (65 mg 3 times a week)", "amount not stated"]);
  });

  it("has no figure at all for a schedule it cannot count", () => {
    const custom = { ...daily("Iron 65"), schedule: "custom_note" as const, schedule_note: "when I remember" };
    const [iron] = computeDailyTotals([iron65], [custom], index);
    expect(iron).toMatchObject({ combined: null, peak: null });
    expect(iron!.sources[0]!.note).toBe("no fixed daily amount on this schedule");
  });
});

describe("unrecorded label-to-dose basis", () => {
  it("never reports 2,000 IU per two-capsule serving as 4,000 IU", () => {
    const product = mkProduct("two-capsules", [activeNode("Vitamin D", "vitamin d", 2000, "IU")]);
    product.strength_text = "2,000 IU per two-capsule serving";
    product.form = "capsule";
    const regimen = Regimen.parse({ product_id: product.id, confirmed: true, prn: false,
      dose_quantity: 2, dose_unit: "capsule", schedule: "daily" });
    const [total] = computeDailyTotals([product], [regimen], index);
    expect(total).toMatchObject({ substance: "vitamin d", combined: null,
      subtotals: [], completeness: "partial_unknown", unquantifiedSources: [product.id] });
    expect(total.display).toContain("daily amount not quantifiable");
    expect(product.ingredients[0].amount).toEqual({ value: 2000, unit: "IU" });
  });
});


describe("recorded serving basis", () => {
  it("totals label amounts against the recorded serving, scaled by what is taken", () => {
    const product = mkProduct("k2d", [activeNode("Vitamin D3", "vitamin d", 1000, "IU"), activeNode("Vitamin K2 (as MK-7)", "vitamin k", 240, "mcg")]);
    product.form = "capsule";
    product.serving = { quantity: 1, unit: "capsule" };
    const twoADay = Regimen.parse({ product_id: product.id, confirmed: true, prn: false, dose_quantity: 2, dose_unit: "capsule", schedule: "daily" });
    const totals = computeDailyTotals([product], [twoADay], index);
    expect(totals.find((t) => t.substance === "vitamin d")).toMatchObject({ combined: { amount: 2000, unit: "IU" }, completeness: "exact" });
    expect(totals.find((t) => t.substance === "vitamin k")).toMatchObject({ combined: { amount: 480, unit: "mcg" } });
    // One capsule of a two-capsule serving is half the label amount.
    const half = { ...product, serving: { quantity: 2, unit: "capsule" } };
    const oneADay = { ...twoADay, dose_quantity: 1 };
    expect(computeDailyTotals([half], [oneADay], index).find((t) => t.substance === "vitamin d")?.combined).toEqual({ amount: 500, unit: "IU" });
    // A serving in another unit than the dose, or none at all, stays unquantified.
    expect(computeDailyTotals([{ ...product, serving: { quantity: 1, unit: "scoop" } }], [twoADay], index)[0].combined).toBeNull();
    expect(computeDailyTotals([{ ...product, serving: null }], [twoADay], index)[0].combined).toBeNull();
    // A fortnightly injection is not a daily total.
    expect(computeDailyTotals([product], [{ ...twoADay, schedule: "every_two_weeks" }], index)[0].combined?.amount).toBeCloseTo(2000 / 14);
    expect(timesPerDay("every_two_weeks")).toBeCloseTo(1 / 14);
    expect(timesPerDay("monthly")).toBeCloseTo(1 / 30);
  });

  it("does not list blend members as unverified ingredients of their own", () => {
    const totals = computeDailyTotals([proprietaryBlendSupplement], [daily(proprietaryBlendSupplement.id)], index);
    expect(totals.filter((t) => t.display.startsWith("Unverified"))).toHaveLength(0);
  });
});

describe("unmatched ingredient names and occurrence identity", () => {
  it.each([
    ["patient:vitamin", "Unknown botanical"],
    ["patient", "Unknown: botanical"],
    ["patient:other:vitamin", "Unknown: botanical: extract"],
  ])("preserves ingredient names for product %s and ingredient %s", (id, name) => {
    const product = mkProduct(id, [activeNode(name, null, 200, "mg")]);
    const [total] = computeDailyTotals([product], [daily(id)], index);
    expect(total).toMatchObject({
      substance: name, entry: null, combined: null, subtotals: [],
      unquantifiedSources: [id], completeness: "partial_unknown",
    });
  });

  it("keeps equal unmatched occurrences separate within and across products", () => {
    const name = "Unknown: botanical";
    const first = mkProduct("patient:vitamin", [
      activeNode(name, null, 200, "mg"), activeNode(name, null, 100, "mg"),
      activeNode("Vitamin D", "vitamin d", 2000, "IU"),
    ]);
    const second = mkProduct("patient:other:vitamin", [activeNode(name, null, 50, "mg")]);
    const totals = computeDailyTotals([first, second], [], index);
    const unmatched = totals.filter(total => total.entry === null);
    expect(unmatched).toHaveLength(3);
    expect(unmatched.map(total => total.substance)).toEqual([name, name, name]);
    expect(unmatched.map(total => total.unquantifiedSources)).toEqual([[first.id], [first.id], [second.id]]);
    expect(unmatched.every(total => total.productCount === 1 && !total.multiSource && total.combined === null)).toBe(true);
    expect(totals.filter(total => total.entry !== null).map(total => total.substance)).toEqual(["vitamin d"]);
  });
});

describe("combined across products", () => {
  it("adds up any active registry substance, never excipients, inactive entries or unmatched names", () => {
    expect(combinesAcrossProducts("vitamin d")).toBe(true);
    expect(combinesAcrossProducts("benfotiamine")).toBe(true);
    expect(combinesAcrossProducts("paba")).toBe(true);
    expect(combinesAcrossProducts("cellulose")).toBe(false);
    expect(combinesAcrossProducts("vitamin d", "other")).toBe(false);
    expect(combinesAcrossProducts("not a registry substance")).toBe(false);
  });

  const withServing = (product: Product) => ({ ...product, serving: { quantity: 1, unit: "tablet" } });
  const k2d = withServing(mkProduct("K2D", [activeNode("Vitamin D3 (as cholecalciferol)", "vitamin d", 25, "mcg"), activeNode("Benfotiamine", "benfotiamine", 250, "mg")]));
  const drops = withServing(mkProduct("D drops", [activeNode("Vitamin D3", "vitamin d", 1000, "IU"), activeNode("Cellulose", "cellulose", 5, "mg")]));
  const hair = withServing(mkProduct("Hair", [activeNode("Bamboo extract", null, 30, "mg"), activeNode("Vitamin D", "vitamin d", null, null, "not_declared")]));

  it("sums a substance from two products per day and keeps each product's part in label wording", () => {
    const [vitD, ...rest] = combinedAcrossProducts([k2d, drops], [daily("K2D", 2), daily("D drops")], index);
    expect(rest).toEqual([]);
    expect(vitD!.substance).toBe("vitamin d");
    expect(vitD!.display).toBe("75 mcg (3,000 IU)");
    expect(vitD!.sources.map((s) => [s.productName, s.ingredientName, s.amount, s.note])).toEqual([
      ["K2D", "Vitamin D3 (as cholecalciferol)", { value: 50, unit: "mcg" }, null],
      ["D drops", "Vitamin D3", { value: 1000, unit: "IU" }, null],
    ]);
  });

  it("leaves out single-product substances unless they reach the upper intake level", () => {
    expect(combinedAcrossProducts([k2d], [daily("K2D", 2)], index)).toEqual([]);
    const [high] = combinedAcrossProducts([k2d], [daily("K2D", 4)], index);
    expect(high!.substance).toBe("vitamin d");
    expect(high!.aboveUlNote).toContain("upper intake level");
  });

  it("says why a part is not counted and never combines unmatched names", () => {
    const totals = combinedAcrossProducts([k2d, hair, { ...hair, id: "Hair 2" }], [daily("K2D"), daily("Hair"), daily("Hair 2")], index);
    expect(totals.map((t) => t.substance)).toEqual(["vitamin d"]);
    expect(totals[0]!.completeness).toBe("partial_unknown");
    expect(totals[0]!.sources.map((s) => s.note)).toEqual([null, "amount not stated", "amount not stated"]);
    const unconfirmed = combinedAcrossProducts([k2d, drops], [daily("K2D")], index);
    expect(unconfirmed[0]!.sources[1]!.note).toBe("daily amount unknown until the dose is confirmed");
    const noServing = combinedAcrossProducts([k2d, { ...drops, serving: null }], [daily("K2D"), daily("D drops")], index);
    expect(noServing[0]!.sources[1]!.note).toBe("label serving size not recorded");
    const weekly = combinedAcrossProducts([k2d, drops], [daily("K2D"), { ...daily("D drops"), schedule: "as_needed", prn: true }], index);
    expect(weekly[0]!.sources[1]!.note).toBe("no fixed daily amount on this schedule");
  });

  it("names substances for people", () => {
    expect(substanceDisplayName("vitamin d")).toBe("Vitamin D");
    expect(substanceDisplayName("coenzyme q10")).toBe("Coenzyme Q10");
    expect(substanceDisplayName("vitamin b12")).toBe("Vitamin B12");
    expect(substanceDisplayName("alpha-lipoic acid")).toBe("Alpha-lipoic acid");
  });
});

describe("how a two-unit nutrient reads", () => {
  it("prints vitamin D in both the label's units", () => {
    const k2d = { ...mkProduct("fx-k2d", [activeNode("Vitamin D3 (as cholecalciferol)", "vitamin d", 25, "mcg")]), serving: { quantity: 1, unit: "tablet" } };
    const [vitD] = computeDailyTotals([k2d], [daily("fx-k2d", 2)], index);
    expect(vitD!.display).toBe("50 mcg (2,000 IU)");
    const iu = { ...mkProduct("fx-iu", [activeNode("Vitamin D3", "vitamin d", 1000, "IU")]), serving: { quantity: 1, unit: "tablet" } };
    expect(computeDailyTotals([iu], [daily("fx-iu", 2)], index)[0]!.display).toBe("2,000 IU (50 mcg)");
  });
});
