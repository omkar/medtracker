import { describe, expect, it } from "vitest";
import { Product, Regimen } from "@/lib/schemas";
import { metforminStandard } from "@/lib/fixtures/products";
import { doseSummary, productDisplayName, productStrengthLabel } from "./dose";
import { prepareEntryProduct, prepareProductCorrection } from "@/components/record/correction";
const product = Product.parse({...metforminStandard, strength: {amount: {value: 500, unit: "mg"}, per_quantity: 1, per_unit: "tablet", confirmed: true}});
const regimen = Regimen.parse({product_id: product.id, dose_quantity: 2, dose_unit: "tablet", schedule: "daily", confirmed: true});
describe("confirmed product strength and actual amount taken", () => {
  it("calculates the explicit tablet count independently of prescribed directions", () => {
    expect(doseSummary(product, {...regimen, prescribed_directions: "Take 1,000 mg daily"})).toBe("2 × 500 mg tablets, once daily · 1,000 mg per day");
    expect(doseSummary(product, {...regimen, dose_quantity: null, prescribed_directions: "Take 1,000 mg daily"})).not.toMatch(/per (dose|day)/);
  });
  it("totals fixed daily schedules per day and leaves other schedules without a daily figure", () => {
    expect(doseSummary(product, {...regimen, schedule: "twice_daily"})).toBe("2 × 500 mg tablets, twice daily · 2,000 mg per day");
    for (const schedule of ["every_other_day", "twice_weekly", "three_times_weekly", "weekly", "as_needed", "custom_note"] as const) {
      expect(doseSummary(product, {...regimen, schedule})).not.toContain("per day");
    }
    expect(doseSummary(product, {...regimen, schedule: "daily", prn: true})).not.toContain("per day");
    expect(doseSummary(product, {...regimen, dose_unit: "insulin units"})).not.toContain("per day");
  });
  it("writes pills as count × strength with a total only when it adds something", () => {
    expect(doseSummary(product, {...regimen, dose_quantity: 1})).toBe("1 × 500 mg tablet, once daily");
    expect(doseSummary(product, {...regimen, dose_quantity: 1, schedule: "twice_daily"})).toBe("1 × 500 mg tablet, twice daily · 1,000 mg per day");
    expect(doseSummary(product, {...regimen, dose_quantity: 1, schedule: "three_times_daily"})).toBe("1 × 500 mg tablet, 3 times daily · 1,500 mg per day");
    expect(doseSummary(product, {...regimen, schedule: "four_times_daily"})).toBe("2 × 500 mg tablets, 4 times daily · 4,000 mg per day");
    expect(doseSummary(product, {...regimen, schedule: "weekly"})).toBe("2 × 500 mg tablets, once a week · 1,000 mg per dose");
    // A schedule with days off reads in its own words, with no per-day figure that matches no day.
    expect(doseSummary(product, {...regimen, dose_quantity: 1, schedule: "every_other_day"})).toBe("1 × 500 mg tablet, every other day");
    expect(doseSummary(product, {...regimen, schedule: "twice_weekly"})).toBe("2 × 500 mg tablets, twice a week · 1,000 mg per dose");
    expect(doseSummary(product, {...regimen, dose_quantity: 1, schedule: "three_times_weekly"})).toBe("1 × 500 mg tablet, 3 times a week");
    expect(doseSummary(product, {...regimen, dose_quantity: 0.5})).toBe("½ × 500 mg tablet, once daily · 250 mg per day");
    expect(doseSummary(product, {...regimen, dose_quantity: 1, schedule: "as_needed", prn: true})).toBe("1 × 500 mg tablet, as needed");
  });
  it("uses a confirmed liquid denominator without converting incompatible units", () => {
    const liquid = Product.parse({...product, strength: {...product.strength, amount: {value: 100, unit: "mg"}, per_quantity: 5, per_unit: "mL"}});
    expect(doseSummary(liquid, {...regimen, dose_quantity: 5, dose_unit: "mL"})).toBe("5 mL once daily · 100 mg per 5 mL · 100 mg per day");
    expect(doseSummary(liquid, regimen)).not.toMatch(/per (dose|day)/);
  });
  it("supports an explicitly entered supplement basis without assigning ingredient serving amounts", () => {
    const supplement = Product.parse({...product, kind: "supplement", strength: {...product.strength, per_quantity: 2, per_unit: "capsule"}});
    expect(doseSummary(supplement, {...regimen, dose_quantity: 1, dose_unit: "capsule"})).toContain("250 mg per day");
    expect(supplement.ingredients).toEqual(product.ingredients);
  });
  it.each([
    {...product, strength: null},
    {...product, facts_confirmed: false},
    {...product, strength: {...product.strength!, confirmed: false}},
    {...product, strength: {...product.strength!, per_quantity: null}},
    {...product, strength: {...product.strength!, per_unit: null}},
  ])("does not calculate unverified or missing facts", p => {
    expect(doseSummary(p, regimen)).toMatch(/strength not recorded|strength not confirmed|details not confirmed/);
    expect(doseSummary(p, regimen)).not.toMatch(/per (dose|day)/);
  });
  it("preserves legacy strings and unknown regimens without reinterpretation", () => {
    const legacy = {...regimen, dose_unit: "500mg", confirmed: false};
    expect(doseSummary(product, legacy)).toContain("Directions not confirmed");
    expect(doseSummary(product, legacy)).not.toMatch(/per (dose|day)/);
    expect(legacy.dose_unit).toBe("500mg");
    expect(doseSummary(product, {...regimen, confirmed: false})).not.toMatch(/per (dose|day)/);
    expect(doseSummary(product, {...regimen, schedule: null})).toContain("frequency not recorded");
  });
  it("displays confirmed custom units without incompatible strength arithmetic", () => {
    expect(doseSummary(product, {...regimen, dose_quantity: 10, dose_unit: "insulin units"}))
      .toBe("10 insulin units once daily · 500 mg per tablet");
  });
  it("states a dose drawn from a vial as an amount of drug, with no strength to review", () => {
    const vial = {...product, form: "vial", strength: null, strength_text: "3.75 mg per shot"};
    expect(doseSummary(vial, {...regimen, dose_quantity: 3.75, dose_unit: "mg", schedule: "weekly"})).toBe("3.75 mg once a week");
    expect(doseSummary(vial, {...regimen, dose_quantity: 2, dose_unit: "mg", schedule: "twice_daily"})).toBe("2 mg twice daily · 4 mg per day");
    const labelled = {...vial, strength: {amount: {value: 10, unit: "mg" as const}, per_quantity: 1, per_unit: "mL" as const, confirmed: true}};
    expect(doseSummary(labelled, {...regimen, dose_quantity: 3.75, dose_unit: "mg", schedule: "daily"})).toBe("3.75 mg once daily");
    // The label concentration stays in the product's details, never beside the dose.
    expect(productStrengthLabel(labelled)).toBe("10 mg per 1 mL");
  });
  it("describes structured strength before legacy label text", () => {
    expect(productStrengthLabel({...product, strength_text: null})).toBe("500 mg per tablet");
    expect(productStrengthLabel({...product, strength: null, strength_text: "500 mg"})).toBe("500 mg");
  });
  it("invalidates arithmetic after identity correction but not a strength acknowledgment alone", () => {
    expect(doseSummary(prepareProductCorrection(product, {...product, label_name: "Other drug"}), regimen)).not.toMatch(/per (dose|day)/);
    expect(prepareProductCorrection({...product, strength: {...product.strength!, confirmed: false}}, product).facts_confirmed).toBe(true);
  });
  it("treats a fresh entry and the person's own record as their statement, and inherited facts as a correction", () => {
    const bare = Product.parse({...product, strength: null, ingredients: [], clinical_substance: null, source: "manual"});
    const entered = {...bare, strength: product.strength};
    expect(prepareEntryProduct(bare, entered, true).facts_confirmed).toBe(true);
    // A record the person made by hand or from the catalog stays theirs when edited.
    expect(prepareEntryProduct(bare, entered, false).facts_confirmed).toBe(true);
    expect(prepareEntryProduct(bare, {...entered, label_name: "Changed identity"}, false).facts_confirmed).toBe(true);
    // Facts that came from a label photo are corrected, not restated.
    const extracted = {...bare, source: "extraction" as const};
    expect(prepareEntryProduct(extracted, {...extracted, strength: product.strength}, false).facts_confirmed).toBe(false);
    expect(prepareEntryProduct(extracted, {...extracted, label_name: "Changed identity"}, false).facts_confirmed).toBe(false);
    // A draft submitted unconfirmed stays so; the editor submits it confirmed on Save.
    expect(prepareEntryProduct({...bare, facts_confirmed: false}, {...entered, facts_confirmed: false}, true).facts_confirmed).toBe(false);
    // Narrowing "tablet or capsule" to the tapped form is not a correction of an existing record.
    const either = {...bare, form: "tablet or capsule", label_name: "Cetirizine tablet or capsule",
      consumer_medication_bucket: {...bare.consumer_medication_bucket, display_name: "Cetirizine tablet or capsule"}};
    const capsule = {...either, form: "capsule", label_name: "Cetirizine capsule",
      consumer_medication_bucket: {...either.consumer_medication_bucket, display_name: "Cetirizine capsule"}};
    expect(prepareEntryProduct(either, capsule, false).facts_confirmed).toBe(true);
    const inherited = {...either, source: "extraction" as const};
    expect(prepareEntryProduct(inherited, {...capsule, source: "extraction" as const}, false).facts_confirmed).toBe(true);
    expect(prepareEntryProduct(inherited, {...capsule, source: "extraction" as const, form: "softgel"}, false).facts_confirmed).toBe(false);
  });
});

describe("display names", () => {
  const base = Product.parse({ ...product, strength: null, strength_text: null });
  it("names the picked form when the catalog name offers two", () => {
    expect(productDisplayName({ ...base, label_name: "Ibuprofen tablet or capsule", form: "capsule" })).toBe("Ibuprofen capsule");
  });
  it("capitalises a name typed all in lower case, and leaves other names alone", () => {
    expect(productDisplayName({ ...base, label_name: "biotin 5000" })).toBe("Biotin 5000");
    expect(productDisplayName({ ...base, label_name: "R-Lipoic Acid" })).toBe("R-Lipoic Acid");
  });
});
