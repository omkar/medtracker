import { describe, it, expect, afterEach } from "vitest";
import { Product, Regimen } from "../schemas";
import { metforminStandard, centrumSilver } from "../fixtures/products";
import {
  createMemoryStorage,
  loadLocalWorkspace,
  saveLocalWorkspace,
  WORKSPACE_STORAGE_KEY,
} from "./local-store";
import { Workspace } from "./workspace";
import {
  parseRecord,
  saveAddedProduct,
  updateAddedProduct,
  deleteAddedProduct,
  loadAddedProducts,
  STORAGE_KEY,
} from "@/components/add/addedProducts";
import { computeDailyTotals } from "../totals";
import { defaultRegistryIndex } from "../registry";
import { buildSheetModel } from "../sheet";

function record() {
  return {
    product: Product.parse({
      ...centrumSilver,
      id: "safety",
      form: null,
      strength_text: "Label text preserved",
      facts_confirmed: true,
    }),
    regimen: Regimen.parse({
      product_id: "safety",
      confirmed: true,
      prescribed_directions: "Follow the taper on the label",
      notes: "Currently holding",
    }),
  };
}
afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("clinical safety persistence", () => {
  it("reads old records without losing any legacy facts or treating them as confirmed", () => {
    const {
      active: _a,
      facts_confirmed: _f,
      strength_text: _s,
      ...oldProduct
    } = metforminStandard;
    void _a;
    void _f;
    void _s;
    const old = {
      product: oldProduct,
      regimen: {
        product_id: oldProduct.id,
        dose_quantity: 1,
        dose_unit: "tablet",
        schedule: "daily",
        prn: false,
        notes: "Patient-entered instruction",
      },
    };
    const migrated = parseRecord(old);
    expect(migrated.product.facts_confirmed).toBe(false);
    expect(migrated.product.active).toBe(true);
    expect(migrated.product.clinical_substance).toEqual(
      old.product.clinical_substance,
    );
    expect(migrated.regimen).toMatchObject({
      confirmed: false,
      dose_quantity: 1,
      notes: "Patient-entered instruction",
    });
    expect(parseRecord(migrated)).toEqual(migrated);
  });
  it("round-trips null facts and both kinds of directions through workspace storage", () => {
    const value = record();
    const workspace = Workspace.parse({
      person: { id: "person", created_at: "2026-09-04T00:00:00Z" },
      products: [value.product],
      regimens: [value.regimen],
    });
    const storage = createMemoryStorage();
    saveLocalWorkspace(workspace, storage);
    expect(loadLocalWorkspace(storage)).toEqual(workspace);
    expect(JSON.parse(storage.getItem(WORKSPACE_STORAGE_KEY)!)).toMatchObject({
      products: [{ form: null }],
      regimens: [{ dose_quantity: null, schedule: null, prn: null }],
    });
  });
  it("persists corrections, inactivity, reactivation and deletion without stale rows", () => {
    const storage = createMemoryStorage();
    Object.assign(globalThis, { window: { localStorage: storage } });
    const value = record();
    saveAddedProduct(value);
    const edited = {
      ...value,
      product: {
        ...value.product,
        label_name: "Unlisted vitamin",
        active: false,
      },
    };
    updateAddedProduct(edited);
    expect(loadAddedProducts()).toEqual([edited]);
    expect(
      buildSheetModel({
        generatedAt: "2026-09-04",
        products: [edited.product],
        regimens: [edited.regimen],
      }).productCount,
    ).toBe(0);
    updateAddedProduct({
      ...edited,
      product: { ...edited.product, active: true },
    });
    expect(loadAddedProducts()[0].product.active).toBe(true);
    deleteAddedProduct(value.product.id);
    expect(loadAddedProducts()).toEqual([]);
  });
  it("refuses to overwrite corrupt storage and rejects mismatched record ids", () => {
    const storage = createMemoryStorage();
    Object.assign(globalThis, { window: { localStorage: storage } });
    storage.setItem(STORAGE_KEY, "corrupt existing data");
    expect(() => saveAddedProduct(record())).toThrow();
    expect(storage.getItem(STORAGE_KEY)).toBe("corrupt existing data");
    expect(() =>
      parseRecord({
        ...record(),
        regimen: { ...record().regimen, product_id: "different" },
      }),
    ).toThrow();
  });
  it("keeps absent, legacy, PRN and unknown-dose contributions out of exact totals", () => {
    const value = record();
    for (const regimens of [
      [],
      [value.regimen],
      [
        Regimen.parse({
          product_id: "safety",
          dose_quantity: 1,
          dose_unit: "tablet",
          schedule: "daily",
        }),
      ],
      [
        Regimen.parse({
          product_id: "safety",
          dose_quantity: 1,
          dose_unit: "tablet",
          schedule: "as_needed",
          prn: true,
          confirmed: true,
        }),
      ],
    ]) {
      const totals = computeDailyTotals(
        [value.product],
        regimens,
        defaultRegistryIndex,
      );
      expect(totals.length).toBeGreaterThan(0);
      expect(
        totals.every(
          (t) => t.combined === null && t.completeness === "partial_unknown",
        ),
      ).toBe(true);
    }
  });
  it("retains each unmatched active occurrence visibly without inventing identity or a total", () => {
    const value = record();
    const unknown = {
      ...value.product.ingredients[0],
      name: "Unknown botanical",
      matched_registry_substance: null,
    };
    const product = {
      ...value.product,
      ingredients: [
        unknown,
        {
          ...unknown,
          label_section: "other" as const,
          name: "Unknown excipient",
        },
      ],
    };
    const totals = computeDailyTotals(
      [product, { ...product, id: "second" }],
      [],
      defaultRegistryIndex,
    );
    expect(totals).toHaveLength(2);
    expect(
      totals.every(
        (t) =>
          t.substance === "Unknown botanical" &&
          t.productCount === 1 &&
          t.entry === null &&
          t.combined === null &&
          t.display.includes("Unverified"),
      ),
    ).toBe(true);
  });
});
