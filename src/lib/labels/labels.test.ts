import { describe, expect, it } from "vitest";
import { Product } from "@/lib/schemas";
import hsnUltra from "./fixtures/dsld-277703.json" with { type: "json" };
import { formatUpc, looksLikeUpc, sameUpc, searchLabels, type DsldLabel, type DsldRow } from "./dsld";
import { labelForm, labelToDraft, servingUnitOf } from "./toProduct";
import { checkAgainstDailyValue } from "./unitCheck";

const hsn = hsnUltra as unknown as DsldLabel;

function row(name: string, quantity: number, unit: string, extra: Partial<DsldRow> = {}): DsldRow {
  return {
    name,
    category: null,
    ingredientGroup: null,
    quantity: [{ servingSizeOrder: 1, operator: "=", quantity, unit, dailyValueTargetGroup: [] }],
    forms: [],
    nestedRows: [],
    ...extra,
  };
}

function label(ingredientRows: DsldRow[]): DsldLabel {
  return { ...hsn, ingredientRows, otheringredients: null };
}

describe("checkAgainstDailyValue", () => {
  it("fixes a mg/mcg slip the % Daily Value contradicts", () => {
    // Biotin DV is 30 mcg; 20,000% of it is 6,000 mcg, not 6,000 mg.
    const check = checkAgainstDailyValue({ substance: "biotin", value: 6000, unit: "mg", percentDv: 20000, label: "Biotin" });
    expect(check).toEqual({
      status: "corrected",
      unit: "mcg",
      message: "Biotin: changed 6,000 mg to 6,000 mcg to match its 20,000% Daily Value.",
    });
  });

  it("accepts amounts whose % Daily Value agrees within label rounding", () => {
    expect(checkAgainstDailyValue({ substance: "vitamin c", value: 250, unit: "mg", percentDv: 278, label: "Vitamin C" }).status).toBe("ok");
    expect(checkAgainstDailyValue({ substance: "manganese", value: 2, unit: "mg", percentDv: 87, label: "Manganese" }).status).toBe("ok");
  });

  it("flags a disagreement it can't explain, without changing anything", () => {
    const check = checkAgainstDailyValue({ substance: "vitamin c", value: 250, unit: "mg", percentDv: 50, label: "Vitamin C" });
    expect(check.status).toBe("mismatch");
  });

  it("skips what it can't check: no DV, no mass unit, or a tiny percent", () => {
    expect(checkAgainstDailyValue({ substance: "coenzyme q10", value: 60, unit: "mg", percentDv: 100, label: "CoQ10" }).status).toBe("unchecked");
    expect(checkAgainstDailyValue({ substance: "vitamin d", value: 1000, unit: "IU", percentDv: 125, label: "Vitamin D" }).status).toBe("unchecked");
    expect(checkAgainstDailyValue({ substance: "biotin", value: 1, unit: "mg", percentDv: 1, label: "Biotin" }).status).toBe("unchecked");
  });
});

describe("labelToDraft (Hair/Skin/Nails Ultra, DSLD 277703)", () => {
  const draft = labelToDraft(hsn, "hsn");
  const byName = (prefix: string) => draft.product.ingredients.find((n) => n.name.startsWith(prefix))!;

  it("prefills a schema-valid, unconfirmed supplement per label serving", () => {
    expect(() => Product.parse(draft.product)).not.toThrow();
    expect(draft.product).toMatchObject({
      label_name: "Hair/Skin/Nails Ultra",
      brand: "Pure Encapsulations",
      kind: "supplement",
      form: "capsule",
      source: "label_database",
      facts_confirmed: false,
      serving: { quantity: 2, unit: "capsule" },
    });
    expect(draft.regimen).toMatchObject({ dose_quantity: null, dose_unit: "capsule", schedule: null });
    expect(draft.source).toMatchObject({
      url: "https://dsld.od.nih.gov/label/277703",
      thumbnailUrl: "https://api.ods.od.nih.gov/dsld/s3/pdf/thumbnails/277703.jpg",
      imageUrl: "https://api.ods.od.nih.gov/dsld/s3/pdf/277703.pdf",
    });
  });

  it("remembers which label it came from, so the saved product can link back", () => {
    expect(draft.product.label_reference).toEqual({ database: "dsld", id: "277703", entry_date: "2022-11-22" });
  });

  it("records biotin in mcg and says why", () => {
    expect(byName("Biotin").amount).toEqual({ value: 6000, unit: "mcg" });
    expect(byName("Biotin").provenance.source_text).toBe("6,000 mg");
    expect(draft.notes).toEqual([expect.objectContaining({ ingredient: "Biotin", status: "corrected" })]);
  });

  it("matches nutrients and keeps their label forms", () => {
    expect(byName("Zinc")).toMatchObject({ name: "Zinc (as Zinc Citrate)", matched_registry_substance: "zinc", amount: { value: 30, unit: "mg" } });
    expect(byName("Niacin").matched_registry_substance).toBe("niacin");
  });

  it("folds a same-nutrient form into the parent instead of a second line", () => {
    const folate = byName("Folate");
    expect(folate.amount).toEqual({ value: 667, unit: "mcg" });
    expect(folate.provenance.source_text).toBe("667 mcg DFE (L-5-MTHF 400 mcg)");
    expect(draft.product.ingredients.filter((n) => n.matched_registry_substance === "folate")).toHaveLength(1);
  });

  it("keeps the DFE basis and the named form the label restates folate as", () => {
    const folate = byName("Folate");
    expect(folate.amount_basis).toBe("DFE");
    expect(folate.amount_form).toEqual({ name: "L-5-MTHF", amount: { value: 400, unit: "mcg" } });
    expect(byName("Zinc").amount_basis).toBeNull();
    expect(byName("Zinc").amount_form).toBeUndefined();
    // A complex "providing" part of itself is not the same amount restated.
    expect(byName("BioCell").amount_form).toBeUndefined();
  });

  it("lists the parts of a complex with their declared amounts", () => {
    expect(byName("BioCell").amount).toEqual({ value: 500, unit: "mg" });
    expect(byName("Chondroitin Sulfate")).toMatchObject({
      matched_registry_substance: "chondroitin",
      amount: { value: 100, unit: "mg" },
    });
    expect(byName("Hyaluronic Acid").amount).toEqual({ value: 50, unit: "mg" });
  });

  it("keeps other ingredients without amounts", () => {
    const other = draft.product.ingredients.filter((n) => n.label_section === "other");
    expect(other.map((n) => n.name)).toEqual(["Vegetarian Capsule (Cellulose, Water)", "Potato Starch", "Ascorbyl Palmitate"]);
    expect(other.every((n) => n.amount.value === null && n.matched_registry_substance === null)).toBe(true);
  });
});

describe("labelToDraft (other label shapes)", () => {
  it("turns a blend with undeclared members into a blend total, never inferring member amounts", () => {
    const blend = row("Energy Blend", 450, "mg", {
      nestedRows: [row("Green Tea extract", 0, "NP"), row("Caffeine", 0, "NP")],
    });
    const [parent] = labelToDraft(label([blend]), "b").product.ingredients;
    expect(parent).toMatchObject({ is_proprietary_blend: true, quantity_status: "proprietary_blend_total", amount: { value: 450, unit: "mg" } });
    expect(parent!.children.map((c) => [c.name, c.amount.value, c.quantity_status])).toEqual([
      ["Green Tea extract", null, "included_in_parent_total_not_declared"],
      ["Caffeine", null, "included_in_parent_total_not_declared"],
    ]);
  });

  it("keeps an unknown unit as label text instead of guessing", () => {
    const [node] = labelToDraft(label([row("Lactobacillus acidophilus", 10, "Billion CFU")]), "p").product.ingredients;
    expect(node).toMatchObject({ amount: { value: null, unit: null }, quantity_status: "unit_unmapped" });
    expect(node!.provenance.source_text).toBe("10 Billion CFU");
  });
});

describe("barcodes", () => {
  it("formats UPC-A and EAN-13 the way DSLD stores them", () => {
    expect(formatUpc("766298013572")).toBe("7 66298 01357 2");
    expect(formatUpc("0766298013572")).toBe("7 66298 01357 2");
    expect(formatUpc("12345")).toBeNull();
    expect(looksLikeUpc("7 66298 01357 2")).toBe(true);
    expect(looksLikeUpc("hair skin nails")).toBe(false);
  });

  it("compares barcodes however they are spaced, and never matches a missing one", () => {
    expect(sameUpc("7 66298 01357 2", "0766298013572")).toBe(true);
    expect(sameUpc("7 66298 01357 2", "766298013572")).toBe(true);
    expect(sameUpc("7 66298 01357 2", "031604013387")).toBe(false);
    expect(sameUpc(null, null)).toBe(false);
    expect(sameUpc("", "766298013572")).toBe(false);
  });

  it("marks a label opened by its own barcode as checked against the bottle, and no other", () => {
    expect(labelToDraft(hsn, "a", "0766298013572").product.bottle_check).toMatchObject({ method: "barcode" });
    // A pick by name, or a barcode this label does not carry, says nothing about the bottle in hand.
    expect(labelToDraft(hsn, "b").product.bottle_check).toBeNull();
    expect(labelToDraft(hsn, "c", "031604013387").product.bottle_check).toBeNull();
    expect(labelToDraft({ ...hsn, upcSku: null } as unknown as DsldLabel, "d", "0766298013572").product.bottle_check).toBeNull();
  });

  it("finds a saved label by barcode in fixture mode", async () => {
    process.env.LABEL_DATABASE = "fixtures";
    try {
      expect((await searchLabels("0766298013572")).map((h) => h.name)).toEqual(["Hair/Skin/Nails Ultra"]);
      expect((await searchLabels("hair skin")).map((h) => h.id)).toEqual(["277703"]);
    } finally {
      delete process.env.LABEL_DATABASE;
    }
  });
});

describe("label form and serving unit", () => {
  it("reads the database's serving wording as a unit the app counts", () => {
    expect(servingUnitOf("Caplet(s)")).toBe("caplet");
    expect(servingUnitOf("Vegetarian Capsule(s)")).toBe("capsule");
    expect(servingUnitOf("Liquid Softgel(s)")).toBe("softgel");
    expect(servingUnitOf("Chewable Tablet(s)")).toBe("tablet");
    expect(servingUnitOf("Gummy(ies)")).toBe("gummy");
    expect(servingUnitOf("mL")).toBe("mL");
    // A unit the app does not count stays as the label words it.
    expect(servingUnitOf("Packet(s)")).toBe("packet");
  });

  it("takes the form from the serving unit, and never shows the database's catch-all", () => {
    expect(labelForm("Other (e.g. tea bag)", "caplet")).toBe("caplet");
    expect(labelForm("Tablet or Pill", "caplet")).toBe("caplet");
    expect(labelForm("Tablet or Pill", null)).toBe("tablet");
    expect(labelForm("Softgel Capsule", "softgel")).toBe("softgel");
    expect(labelForm("Powder", "scoop")).toBe("powder");
    expect(labelForm("Other (e.g. tea bag)", "packet")).toBeNull();
    expect(labelForm("Unknown", null)).toBeNull();
  });

  it("a caplet filed as \"Other\" opens as a caplet you count", () => {
    const caplet: DsldLabel = {
      ...label([row("Thiamin", 15, "mg")]),
      physicalState: { langualCodeDescription: "Other (e.g. tea bag)" },
      servingSizes: [{ minQuantity: 1, maxQuantity: 1, unit: "Caplet(s)" }],
    };
    const draft = labelToDraft(caplet, "p-caplet");
    expect(draft.product.form).toBe("caplet");
    expect(draft.product.serving).toEqual({ quantity: 1, unit: "caplet" });
    expect(draft.regimen.dose_unit).toBe("caplet");
    expect(Product.safeParse(draft.product).success).toBe(true);
  });

  it("keeps the capsule label as it was", () => {
    const draft = labelToDraft(hsn, "p-hsn");
    expect(draft.product.form).toBe("capsule");
    expect(draft.product.serving).toEqual({ quantity: 2, unit: "capsule" });
  });
});
