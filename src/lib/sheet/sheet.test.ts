import { describe, expect, it } from "vitest";

import { buildRegistryIndex, defaultRegistryIndex } from "../registry/index";
import { SheetSnapshot } from "../schemas/sheet";
import type { Product } from "../schemas/product";
import type { Regimen } from "../schemas/regimen";

import { household18, household6 } from "./households";
import {
  buildSheetModel,
  buildSheetSnapshot,
  modelFromSnapshot,
} from "./model";
import { renderSheetHtml } from "./render";

const GENERATED_AT = "2026-07-08T12:00:00.000Z";

describe("Doctor Sheet empty sections", () => {
  it("leaves out both ingredient sections when no product has ingredients", () => {
    const product = { ...household6.products[0], ingredients: [] };
    const html = renderSheetHtml(buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [] }));
    expect(html).not.toContain('data-section="3"');
    expect(html).not.toContain('data-section="4"');
    expect(html).toContain("2 · Over-the-counter");
  });
});

describe("Doctor Sheet product names", () => {
  const base = household6.products[0];
  const nameOf = (product: typeof base) =>
    buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [] }).section3Detail[0].productName;
  const bucket = (release_bucket: typeof base.consumer_medication_bucket.release_bucket) =>
    ({ ...base.consumer_medication_bucket, release_bucket });

  it("does not repeat the form or state a standard release, and adds the brand once", () => {
    const product = { ...base, label_name: "Apixaban tablet", brand: "Eliquis", strength_text: null, form: "tablet", facts_confirmed: true, consumer_medication_bucket: bucket("standard") };
    expect(nameOf(product)).toBe("Apixaban tablet (Eliquis)");
    expect(nameOf({ ...product, label_name: "Eliquis tablet" })).toBe("Eliquis tablet");
  });

  it("splices a confirmed strength into the name and keeps release noise off non-oral products", () => {
    const strength = { amount: { value: 2.5, unit: "mg" as const }, per_quantity: 1, per_unit: "tablet" as const, confirmed: true };
    const product = { ...base, label_name: "Minoxidil tablet", brand: null, strength_text: "2.5 mg", strength, form: "tablet", facts_confirmed: true, consumer_medication_bucket: bucket("standard") };
    expect(nameOf(product)).toBe("Minoxidil 2.5 mg tablet");
    const pen = { ...product, label_name: "Evolocumab pen", form: "pen", strength: { ...strength, value: 140, per_unit: "pen" as const, amount: { value: 140, unit: "mg" as const } }, consumer_medication_bucket: bucket("unknown") };
    expect(nameOf(pen)).toBe("Evolocumab 140 mg pen");
    const supplement = { ...base, kind: "supplement" as const, label_name: "PureHeart K2D", form: "capsule", strength: null, strength_text: null, facts_confirmed: true, consumer_medication_bucket: bucket("unknown") };
    expect(nameOf(supplement)).toBe("PureHeart K2D · capsule");
  });

  it("says when a supplement's facts are from a database label nobody compared with the bottle", () => {
    const picked = { ...base, kind: "supplement" as const, label_name: "PureHeart K2D", form: "capsule", brand: null, strength: null, strength_text: null, facts_confirmed: true,
      source: "label_database" as const, label_reference: { database: "dsld" as const, id: "277703", entry_date: "2022-11-22" }, bottle_check: null, consumer_medication_bucket: bucket("unknown") };
    expect(nameOf(picked)).toBe("PureHeart K2D · capsule · from a 2022 database label, not checked against the bottle");
    expect(renderSheetHtml(buildSheetModel({ generatedAt: GENERATED_AT, products: [picked], regimens: [] }))).toContain("not checked against the bottle");
    // A barcode, a photo or the person's own comparison settles it.
    for (const method of ["barcode", "photo", "by_eye"] as const) {
      expect(nameOf({ ...picked, bottle_check: { method, checked_at: GENERATED_AT } })).toBe("PureHeart K2D · capsule");
    }
  });

  it("lists injected prescriptions before oral ones", () => {
    const pen = { ...base, id: "pen", kind: "rx" as const, label_name: "Zz pen", form: "pen" };
    const tablet = { ...base, id: "tab", kind: "rx" as const, label_name: "Aa tablet", form: "tablet" };
    const model = buildSheetModel({ generatedAt: GENERATED_AT, products: [tablet, pen], regimens: [] });
    expect(model.section1.map((r) => r.productId)).toEqual(["pen", "tab"]);
  });

  it("states a release only when the name does not, and always flags an unknown one", () => {
    const product = { ...base, label_name: "Metformin tablet", brand: null, strength_text: null, form: "tablet", facts_confirmed: true };
    expect(nameOf({ ...product, consumer_medication_bucket: bucket("extended_release") })).toBe("Metformin tablet · extended release");
    expect(nameOf({ ...product, label_name: "Metformin ER/XR tablet", consumer_medication_bucket: bucket("extended_release") })).toBe("Metformin ER/XR tablet");
    expect(nameOf({ ...product, consumer_medication_bucket: bucket("unknown") })).toBe("Metformin tablet · release not recorded");
  });
});

describe("Doctor Sheet model — sections & ordering (§5.4)", () => {
  it("6-product household: every product gets a row, fine print per product", () => {
    const model = buildSheetModel({ generatedAt: GENERATED_AT, ...household6 });
    expect(model.productCount).toBe(6);
    // Every product appears in section 1 or 2 (none demoted off the sheet).
    expect(model.section1.length + model.section2.length).toBe(6);
    expect(model.section3Detail).toHaveLength(6);
    expect(model.section1.every((r) => r.kind === "rx")).toBe(true);
    expect(model.section2.every((r) => r.kind !== "rx")).toBe(true);
  });

  it("18-product household: sections 1–2 hold all products, fine print flows out", () => {
    const model = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    expect(model.productCount).toBe(18);
    expect(model.section1).toHaveLength(6); // Rx
    expect(model.section2).toHaveLength(12); // OTC + supplements
    expect(model.section3Detail).toHaveLength(18); // fine print flows to page 2
    // Section 4 combines the substances the fixtures share across products.
    expect(model.section4Combined.length).toBeGreaterThan(0);
    expect(model.section4Combined.every((r) => r.sourceProductCount >= 2 || r.aboveUlNote !== null)).toBe(true);
  });

  it("orders section 2 as OTC actives → standalone supplements → multivitamins last (§4.1)", () => {
    const model = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    // First three section-2 rows are the OTC drugs.
    expect(model.section2.slice(0, 3).every((r) => r.kind === "otc_drug")).toBe(true);
    // The two multivitamins sort to the very end of section 2.
    const lastTwo = model.section2.slice(-2).map((r) => r.productId);
    expect(lastTwo).toEqual(["fx-centrum-silver", "hh-supp-daily-multi"]);
  });

  it("is deterministic: same input → identical model", () => {
    const a = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    const b = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    expect(a).toEqual(b);
  });
});

describe("Doctor Sheet HTML render (§5.4, §7.3, §8)", () => {
  const model = buildSheetModel({ generatedAt: GENERATED_AT, ...household6 });

  it("renders the four sections in order: products, ingredients by product, combined", () => {
    const html = renderSheetHtml(model);
    const order = [...html.matchAll(/data-section="(\d)"/g)].map((m) => m[1]);
    expect(order).toEqual(["1", "2", "3", "4"]);
    expect(html).toContain("1 · Prescriptions");
    expect(html).toContain("2 · Over-the-counter");
    expect(html).toContain("3 · Ingredients by product");
    expect(html).toContain("4 · Combined across products");
    expect(html).toContain('class="sheet__section sheet__fine-print"');
  });

  it("prints facts only: no disclaimer footer, no diagnosis (§8)", () => {
    const html = renderSheetHtml(model);
    expect(html).not.toContain("self-reported");
    expect(html.toLowerCase()).not.toContain("diagnosis of");
  });

  it("emits the large-type variant when requested (§7.3 large-type mode)", () => {
    expect(renderSheetHtml(model, { largePrint: true })).toContain(
      "sheet sheet--large-print",
    );
    expect(renderSheetHtml(model)).not.toContain("sheet--large-print");
  });

  it("escapes text content", () => {
    const injected = buildSheetModel({
      generatedAt: GENERATED_AT,
      personName: "<script>x</script>",
      products: household6.products,
      regimens: household6.regimens,
    });
    const html = renderSheetHtml(injected);
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("Doctor Sheet snapshot reproducibility (validation rule 10)", () => {
  it("freezes products in sheet order (Rx first) and the resolved aggregate", () => {
    const snap = buildSheetSnapshot({
      snapshotId: "snap-1",
      generatedAt: GENERATED_AT,
      ...household18,
    });
    expect(() => SheetSnapshot.parse(snap)).not.toThrow();
    expect(snap.payload.product_count).toBe(18);
    expect(snap.payload.products.slice(0, 6).every((p) => p.kind === "rx")).toBe(true);
    expect(snap.payload.substance_totals.length).toBeGreaterThan(0);
  });

  it("renders identically after registry updates and after JSON round-trip", () => {
    const snap = buildSheetSnapshot({
      snapshotId: "snap-2",
      generatedAt: GENERATED_AT,
      ...household18,
    });
    const baseline = modelFromSnapshot(snap);

    // A registry update that WOULD change a live render...
    const mutatedIndex = buildRegistryIndex(
      defaultRegistryIndex.entries.map((e) =>
        e.kind === "nutrient" ? { ...e, default_tier: "minor" } : e,
      ),
    );
    const liveAfterUpdate = buildSheetModel(
      { generatedAt: GENERATED_AT, ...household18 },
      mutatedIndex,
    );
    // ...does not touch the frozen snapshot render.
    expect(modelFromSnapshot(snap)).toEqual(baseline);
    expect(liveAfterUpdate.generatedAt).toBe(baseline.generatedAt); // sanity: same inputs

    // Survives serialization to storage and back.
    const roundTripped = SheetSnapshot.parse(JSON.parse(JSON.stringify(snap)));
    expect(modelFromSnapshot(roundTripped)).toEqual(baseline);
  });

  it("snapshot render matches the live render at generation time", () => {
    const live = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    const snap = buildSheetSnapshot({
      snapshotId: "snap-3",
      generatedAt: GENERATED_AT,
      ...household18,
    });
    const fromSnap = modelFromSnapshot(snap);
    // Product rows (sections 1–2), ingredient detail (3) and combined rows (4) are identical.
    expect(fromSnap.section1).toEqual(live.section1);
    expect(fromSnap.section2).toEqual(live.section2);
    expect(fromSnap.section3Detail).toEqual(live.section3Detail);
    expect(fromSnap.section4Combined).toEqual(live.section4Combined);
  });
});

describe("Doctor Sheet ingredients by product — amounts per day (section 3)", () => {
  const supplement: Product = {
    ...household6.products[0],
    id: "fp-supp",
    label_name: "Hair Ultra",
    kind: "supplement",
    form: "capsule",
    brand: null,
    strength_text: null,
    facts_confirmed: true,
    serving: { quantity: 2, unit: "capsule" },
    ingredients: [
      { name: "Biotin", matched_registry_substance: "biotin", amount: { value: 6000, unit: "mcg" }, quantity_status: "declared_exact", label_section: "active", provenance: { method: "manual", source_text: null, has_source_evidence: false }, confidence: 1, is_proprietary_blend: false, children: [] },
      { name: "Collagen blend", matched_registry_substance: null, amount: { value: 300, unit: "mg" }, quantity_status: "proprietary_blend_total", label_section: "active", provenance: { method: "manual", source_text: null, has_source_evidence: false }, confidence: 1, is_proprietary_blend: true, children: [
        { name: "Hyaluronic acid", matched_registry_substance: "hyaluronic acid", amount: { value: null, unit: null }, quantity_status: "included_in_parent_total_not_declared", label_section: "active", provenance: { method: "manual", source_text: null, has_source_evidence: false }, confidence: 1, is_proprietary_blend: false, children: [] },
      ] },
      { name: "Silica", matched_registry_substance: null, amount: { value: null, unit: null }, quantity_status: "not_declared", label_section: "active", provenance: { method: "manual", source_text: null, has_source_evidence: false }, confidence: 1, is_proprietary_blend: false, children: [] },
    ],
  };
  const confirmed = { product_id: "fp-supp", dose_quantity: 1, dose_unit: "capsule", schedule: "daily", schedule_note: null, confirmed: true, prescribed_directions: null, timing: null, prn: false, notes: null, start_date: null, prescriber: null } as const;

  it("scales exact amounts and blend totals to the confirmed dose, never blend members", () => {
    const [entry] = buildSheetModel({ generatedAt: GENERATED_AT, products: [supplement], regimens: [confirmed] }).section3Detail;
    expect(entry.basis).toBe("daily");
    expect(entry.servingNote).toBe("per day, from 1 capsule once daily (label serving: 2 capsules)");
    expect(entry.ingredients.map((i) => i.amountDisplay)).toEqual(["3,000 mcg", "150 mg", "—", "amount not stated"]);
  });

  it("falls back to label amounts without a confirmed dose, and says so", () => {
    const [entry] = buildSheetModel({ generatedAt: GENERATED_AT, products: [supplement], regimens: [{ ...confirmed, confirmed: false }] }).section3Detail;
    expect(entry.basis).toBe("label");
    expect(entry.servingNote).toBe("per label serving of 2 capsules · daily amounts need a confirmed dose");
    expect(entry.ingredients.map((i) => i.amountDisplay)).toEqual(["6,000 mcg", "300 mg", "—", "amount not stated"]);
  });

  it("lists a schedule with days off as what is taken on a day taken, never an average no day matches", () => {
    for (const [schedule, words] of [["every_other_day", "every other day"], ["twice_weekly", "twice a week"], ["three_times_weekly", "3 times a week"], ["weekly", "once a week"]] as const) {
      const [entry] = buildSheetModel({ generatedAt: GENERATED_AT, products: [supplement], regimens: [{ ...confirmed, schedule }] }).section3Detail;
      expect(entry.basis).toBe("day_taken");
      expect(entry.servingNote).toBe(`on days taken, from 1 capsule ${words} (label serving: 2 capsules)`);
      // One capsule of a two-capsule serving, on the day it is taken.
      expect(entry.ingredients.map((i) => i.amountDisplay)).toEqual(["3,000 mcg", "150 mg", "—", "amount not stated"]);
    }
    const html = renderSheetHtml(buildSheetModel({ generatedAt: GENERATED_AT, products: [supplement], regimens: [{ ...confirmed, schedule: "every_other_day" }] }));
    expect(html).toContain('data-basis="day_taken"');
  });

  it("names what is missing when label amounts are shown instead", () => {
    const note = (regimen: Regimen | null, product: Product = supplement) =>
      buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: regimen ? [regimen] : [] }).section3Detail[0]!.servingNote;
    const perServing = "per label serving of 2 capsules · ";
    expect(note(null)).toBe(`${perServing}daily amounts need a confirmed dose`);
    expect(note({ ...confirmed, dose_quantity: null })).toBe(`${perServing}daily amounts need a confirmed dose`);
    // A confirmed dose on a schedule that cannot be counted is not told to confirm its dose.
    expect(note({ ...confirmed, schedule: "custom_note", schedule_note: "Mondays and after long runs" })).toBe(`${perServing}no fixed daily amount on this schedule`);
    expect(note({ ...confirmed, schedule: "as_needed", prn: true })).toBe(`${perServing}taken as needed, so there is no daily amount`);
    expect(note({ ...confirmed, schedule: null })).toBe(`${perServing}daily amounts need how often it is taken`);
    expect(note({ ...confirmed, dose_unit: "scoop" })).toBe(`${perServing}the dose is not counted in label servings`);
    expect(note(confirmed, { ...supplement, facts_confirmed: false })).toBe(`${perServing}daily amounts need the product details confirmed`);
    expect(note(confirmed, { ...supplement, serving: null })).toBe("per label serving · serving size not recorded");
  });

  it("prints a DFE amount with its basis and named form, both scaled to the day", () => {
    const folate = { ...supplement.ingredients[0]!, name: "Folate (as Metafolin)", matched_registry_substance: "folate", amount: { value: 667, unit: "mcg" as const }, amount_basis: "DFE" as const, amount_form: { name: "L-5-MTHF", amount: { value: 400, unit: "mcg" as const } } };
    const product = { ...supplement, ingredients: [folate] };
    const daily = buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [confirmed] }).section3Detail[0]!;
    expect(daily.ingredients[0]!.amountDisplay).toBe("333.5 mcg DFE (200 mcg L-5-MTHF)");
    const label = buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [{ ...confirmed, confirmed: false }] }).section3Detail[0]!;
    expect(label.ingredients[0]!.amountDisplay).toBe("667 mcg DFE (400 mcg L-5-MTHF)");
  });

  it("renders the basis so print can mark it", () => {
    const html = renderSheetHtml(buildSheetModel({ generatedAt: GENERATED_AT, products: [supplement], regimens: [confirmed] }));
    expect(html).toContain('data-basis="daily"');
    expect(html).toContain("per day, from 1 capsule once daily");
  });
});

describe("Doctor Sheet combined across products (section 4)", () => {
  const node = (name: string, matched: string | null, value: number | null, unit: "mcg" | "IU" | "mg" | null) => ({
    name, matched_registry_substance: matched, amount: { value, unit },
    quantity_status: value === null ? "not_declared" as const : "declared_exact" as const, label_section: "active" as const,
    provenance: { method: "manual" as const, source_text: null, has_source_evidence: false }, confidence: 1, is_proprietary_blend: false, children: [],
  });
  const supplement = (id: string, label_name: string, ingredients: Product["ingredients"]): Product => ({
    ...household6.products[0], id, label_name, kind: "supplement", form: "capsule", brand: null, strength: null, strength_text: null,
    facts_confirmed: true, serving: { quantity: 1, unit: "capsule" }, ingredients,
  });
  const regimen = (product_id: string, dose_quantity: number) => ({ product_id, dose_quantity, dose_unit: "capsule", schedule: "daily", schedule_note: null, confirmed: true, prescribed_directions: null, timing: null, prn: false, notes: null, start_date: null, prescriber: null } as const);
  const k2d = supplement("k2d", "PureHeart K2D", [node("Vitamin D3 (as cholecalciferol)", "vitamin d", 25, "mcg")]);
  const drops = supplement("drops", "D3 Drops", [node("Vitamin D3", "vitamin d", 1000, "IU")]);
  const bamboo = supplement("bamboo", "Hair Ultra", [node("Bamboo extract", null, 30, "mg")]);
  const bamboo2 = supplement("bamboo2", "Skin Ultra", [node("Bamboo extract", null, 30, "mg")]);
  const input = { generatedAt: GENERATED_AT, products: [k2d, drops, bamboo, bamboo2], regimens: [regimen("k2d", 2), regimen("drops", 1), regimen("bamboo", 1), regimen("bamboo2", 1)] };

  it("lists a substance from two products with its per-day total and each product's part", () => {
    const model = buildSheetModel(input);
    expect(model.section4Combined).toHaveLength(1);
    const [row] = model.section4Combined;
    expect(row.displayName).toBe("Vitamin D");
    expect(row.totalDisplay).toBe("75 mcg (3,000 IU)");
    expect(row.sources).toEqual([
      { productName: "PureHeart K2D", ingredientName: "Vitamin D3 (as cholecalciferol)", amountDisplay: "50 mcg" },
      { productName: "D3 Drops", ingredientName: "Vitamin D3", amountDisplay: "1,000 IU" },
    ]);
    const html = renderSheetHtml(model);
    expect(html).toContain("4 · Combined across products");
    expect(html).toContain('<span class="sheet__source-product">PureHeart K2D</span>: Vitamin D3 (as cholecalciferol) <span class="sheet__source-amount">50 mcg</span>');
    // Equal unmatched label text is never added up.
    expect(html).not.toContain('data-substance="Bamboo extract"');
    expect(html.indexOf("3 · Ingredients by product")).toBeLessThan(html.indexOf("4 · Combined across products"));
  });

  it("says so in one line when nothing overlaps", () => {
    const html = renderSheetHtml(buildSheetModel({ ...input, products: [k2d, bamboo], regimens: [regimen("k2d", 2), regimen("bamboo", 1)] }));
    expect(html).toContain("No recorded ingredient comes from more than one product.");
    expect(html).not.toContain("sheet__table--combined");
  });

  it("prints vitamin D in both of its label units on the product's own line", () => {
    const amounts = (model: ReturnType<typeof buildSheetModel>) =>
      Object.fromEntries(model.section3Detail.flatMap((d) => d.ingredients.map((i) => [`${d.productName}: ${i.name}`, i.amountDisplay])));
    // One vitamin D product has no combined row, so its own line carries the IU figure.
    const alone = { ...input, products: [k2d, bamboo], regimens: [regimen("k2d", 2), regimen("bamboo", 1)] };
    expect(buildSheetModel(alone).section4Combined).toHaveLength(0);
    expect(amounts(buildSheetModel(alone))).toEqual({
      "PureHeart K2D: Vitamin D3 (as cholecalciferol)": "50 mcg (2,000 IU)",
      "Hair Ultra: Bamboo extract": "30 mg",
    });
    // A label in IU reads in mcg too; a line not matched to vitamin D is left as printed.
    const unmatched = supplement("other", "Mystery D", [node("Vitamin D3", null, 25, "mcg")]);
    const both = { ...input, products: [drops, unmatched], regimens: [regimen("drops", 1), regimen("other", 1)] };
    expect(amounts(buildSheetModel(both))).toEqual({ "D3 Drops: Vitamin D3": "1,000 IU (25 mcg)", "Mystery D: Vitamin D3": "25 mcg" });
    // A frozen snapshot prints the same lines.
    const snap = buildSheetSnapshot({ ...alone, snapshotId: "snap-d" });
    expect(amounts(modelFromSnapshot(snap))).toEqual(amounts(buildSheetModel(alone)));
    expect(renderSheetHtml(buildSheetModel(alone))).toContain("50 mcg (2,000 IU)");
  });

  it("freezes the display and parts in the snapshot", () => {
    const snap = buildSheetSnapshot({ ...input, snapshotId: "snap-c" });
    expect(snap.payload.substance_totals.map((t) => [t.substance, t.display, t.sources.length])).toEqual([["vitamin d", "75 mcg (3,000 IU)", 2]]);
    expect(modelFromSnapshot(snap).section4Combined).toEqual(buildSheetModel(input).section4Combined);
  });

  it("adds a product taken every other day as its average, with the most in one day and where it comes from", () => {
    const multi = supplement("multi", "Daily Multi", [node("Iron", "iron", 18, "mg")]);
    const iron = supplement("iron", "Iron 65", [node("Iron (as ferrous sulfate)", "iron", 65, "mg")]);
    const everyOtherDay = { ...regimen("iron", 1), schedule: "every_other_day" as const };
    const mixed = { generatedAt: GENERATED_AT, products: [multi, iron], regimens: [regimen("multi", 1), everyOtherDay] };
    const model = buildSheetModel(mixed);
    const [row] = model.section4Combined;
    expect(row).toMatchObject({
      displayName: "Iron",
      totalDisplay: "50.5 mg on average, up to 83 mg on days taken",
      aboveUlNote: "Daily average exceeds NIH upper intake level (45 mg) — worth mentioning to your clinician.",
      tier: "notable",
    });
    expect(row.sources.map((source) => source.amountDisplay)).toEqual(["18 mg", "32.5 mg on average (65 mg every other day)"]);
    // The ingredient section shows the same product as the 65 mg it is on the day.
    expect(model.section3Detail.find((entry) => entry.productId === "iron")).toMatchObject({ basis: "day_taken", ingredients: [{ amountDisplay: "65 mg" }] });

    // Alone it averages under the upper level, and is listed because its day taken is not.
    const alone = buildSheetModel({ generatedAt: GENERATED_AT, products: [iron], regimens: [everyOtherDay] }).section4Combined;
    expect(alone.map((r) => [r.totalDisplay, r.aboveUlNote])).toEqual([[
      "32.5 mg on average, up to 65 mg on days taken",
      "Amount on days taken exceeds NIH upper intake level (45 mg); the daily average does not — worth mentioning to your clinician.",
    ]]);

    // Both figures and the note are frozen as printed.
    const snap = buildSheetSnapshot({ ...mixed, snapshotId: "snap-days-off" });
    expect(() => SheetSnapshot.parse(JSON.parse(JSON.stringify(snap)))).not.toThrow();
    expect(modelFromSnapshot(SheetSnapshot.parse(JSON.parse(JSON.stringify(snap)))).section4Combined).toEqual(model.section4Combined);
    expect(renderSheetHtml(modelFromSnapshot(snap))).toBe(renderSheetHtml(model));
  });

  it("adds folate only within one basis and labels the total with it", () => {
    const dfe = (id: string, value: number) => supplement(id, `Folate ${id}`, [{ ...node("Folate", "folate", value, "mcg"), amount_basis: "DFE" as const }]);
    const plain = supplement("fa", "Folic acid", [node("Folic acid", "folate", 400, "mcg")]);
    const same = buildSheetModel({ generatedAt: GENERATED_AT, products: [dfe("a", 667), dfe("b", 400)], regimens: [regimen("a", 1), regimen("b", 1)] }).section4Combined[0]!;
    expect(same.totalDisplay).toBe("1,067 mcg DFE");
    expect(same.sources.map((src) => src.amountDisplay)).toEqual(["667 mcg DFE", "400 mcg DFE"]);
    const mixed = buildSheetModel({ generatedAt: GENERATED_AT, products: [dfe("a", 667), plain], regimens: [regimen("a", 1), regimen("fa", 1)] }).section4Combined[0]!;
    expect(mixed.completeness).toBe("units_not_combined");
    expect(mixed.totalDisplay).toBe("667 mcg DFE + 400 mcg");
  });

  it("drops the form from the product name when the directions already name it", () => {
    const model = buildSheetModel(input);
    expect(model.section2.find((r) => r.productId === "k2d")).toMatchObject({ productName: "PureHeart K2D", regimenSummary: expect.stringContaining("2 capsules") });
    const unrecorded = buildSheetModel({ ...input, regimens: [] });
    expect(unrecorded.section2.find((r) => r.productId === "k2d")?.productName).toBe("PureHeart K2D · capsule");
  });
});

describe("Doctor Sheet header", () => {
  it("prints the date it was prepared, without the time", () => {
    const html = renderSheetHtml(buildSheetModel({ generatedAt: "2026-10-27T15:59:00", personName: "A. Person", ...household6 }));
    expect(html).toContain("A. Person · Prepared Oct 27, 2026</p>");
    expect(html).not.toMatch(/Prepared[^<]*(AM|PM)/u);
  });
  it("ends with a reviewed-by line, and gives both product tables the same columns", () => {
    const html = renderSheetHtml(buildSheetModel({ generatedAt: GENERATED_AT, ...household6 }));
    expect(html).toMatch(/<footer class="sheet__footer"[^>]*>Reviewed by <span class="sheet__write-in"[^>]*><\/span> Date <span class="sheet__write-in sheet__write-in--short"[^>]*><\/span><\/footer><\/article>$/u);
    expect(html.match(/<colgroup><col class="sheet__col-name"><col><\/colgroup>/gu)).toHaveLength(2);
  });
});

describe("Doctor Sheet unknowns", () => {
  const base = household6.products[0];
  const nameOf = (product: typeof base) =>
    buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [] }).section1.concat(
      buildSheetModel({ generatedAt: GENERATED_AT, products: [product], regimens: [] }).section2)[0]!;

  it("does not repeat a strength the name already carries, and says the open question once", () => {
    const notSure = { ...base, kind: "rx" as const, label_name: "Lisinopril 10 mg", strength_text: "10 mg", strength: null, form: null, brand: null, facts_confirmed: true,
      consumer_medication_bucket: { ...base.consumer_medication_bucket, release_bucket: "unknown" as const, user_needs_to_choose_release_profile: true } };
    const row = nameOf(notSure);
    expect(row.productName).toBe("Lisinopril 10 mg · form or release not sure");
    expect(row.regimenSummary).toBe("Directions not recorded");
  });

  it("lists inactive ingredients by name without calling their amount missing", () => {
    const model = buildSheetModel({ generatedAt: GENERATED_AT, ...household18 });
    const others = model.section3Detail.flatMap((e) => e.ingredients).filter((i) => i.labelSection === "other");
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((i) => i.amountDisplay === "" || /\d/u.test(i.amountDisplay))).toBe(true);
  });
});
