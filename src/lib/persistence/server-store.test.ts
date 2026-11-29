import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import type { Db } from "../../db/client";
import * as schema from "../../db/schema";
import { user } from "../../db/schema";

import { workspaceFixture } from "./fixtures";
import { emptyWorkspace, type Workspace } from "./workspace";
import { loadServerWorkspace, saveServerWorkspace } from "./server-store";

/**
 * Server-side round-trip against a real Postgres (PGlite, in-process WASM) so
 * the persistence path is exercised end-to-end with the committed migrations —
 * no Neon, no keys, fully offline (§7).
 */
let db: Db;

beforeAll(async () => {
  const client = new PGlite();
  const pglite = drizzle(client, { schema });
  await migrate(pglite, { migrationsFolder: "drizzle" });
  db = pglite as unknown as Db;

  // Seed the auth users a signed-in person links to (person.user_id FK).
  await pglite.insert(user).values([
    { id: "fx-user-1", name: "User One", email: "one@example.com" },
    { id: "fx-user-2", name: "User Two", email: "two@example.com" },
  ]);
});

describe("server workspace persistence (signed-in, §7)", () => {
  it("round-trips a workspace: save then load is deep-equal", async () => {
    await saveServerWorkspace(db, workspaceFixture, "fx-user-1");

    const loaded = await loadServerWorkspace(db, workspaceFixture.person.id);
    expect(loaded).toEqual(workspaceFixture);
  });

  it("keeps the label a product was filled in from, and how it was checked against the bottle", async () => {
    const label_reference = { database: "dsld" as const, id: "277703", entry_date: "2022-11-22" };
    const bottle_check = { method: "photo" as const, checked_at: "2026-11-26T00:00:00.000Z" };
    const withLabel: Workspace = {
      ...workspaceFixture,
      products: workspaceFixture.products.map((p, i) => (i === 0 ? { ...p, label_reference, bottle_check } : p)),
    };
    await saveServerWorkspace(db, withLabel, "fx-user-1");
    const loaded = await loadServerWorkspace(db, withLabel.person.id);
    const saved = loaded?.products.find((p) => p.id === withLabel.products[0]!.id);
    expect(saved?.label_reference).toEqual(label_reference);
    expect(saved?.bottle_check).toEqual(bottle_check);
    expect(loaded?.products.filter((p) => p.label_reference !== null)).toHaveLength(1);
    expect(loaded?.products.filter((p) => p.bottle_check !== null)).toHaveLength(1);
  });

  it("preserves proprietary-blend children as null-amount folded members", async () => {
    await saveServerWorkspace(db, workspaceFixture, "fx-user-1");
    const loaded = await loadServerWorkspace(db, workspaceFixture.person.id);

    const blend = loaded?.products.find((p) => p.id === "fx-sleep-blend");
    const blendRoot = blend?.ingredients.find((n) => n.is_proprietary_blend);
    expect(blendRoot?.children.length).toBeGreaterThan(0);
    for (const child of blendRoot?.children ?? []) {
      expect(child.amount.value).toBeNull();
      expect(child.quantity_status).toBe(
        "included_in_parent_total_not_declared",
      );
    }
  });

  it("save is a full replace: removed products do not linger", async () => {
    const person = {
      id: "fx-person-replace",
      name: null,
      created_at: "2026-07-08T00:00:00.000Z",
    };
    // Product ids are globally unique, so this person gets its own copies
    // (fixtures share ids across other tests). `rep-a` is dropped on the second
    // save to prove the replace clears it.
    const base = workspaceFixture.products.find((p) => p.id === "fx-fish-oil")!;
    const productA = { ...base, id: "rep-a" };
    const productB = { ...base, id: "rep-b" };
    const regimenFor = (productId: string) => ({
      confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: productId,
      dose_quantity: 1,
      dose_unit: "softgel",
      schedule: "daily" as const,
      timing: null,
      prn: false,
      notes: null,
      start_date: null,
      prescriber: null,
    });

    const full: Workspace = {
      person,
      products: [productA, productB],
      regimens: [regimenFor("rep-a"), regimenFor("rep-b")],
    };
    await saveServerWorkspace(db, full, "fx-user-2");

    const trimmed: Workspace = {
      person,
      products: [productB],
      regimens: [regimenFor("rep-b")],
    };
    await saveServerWorkspace(db, trimmed, "fx-user-2");

    const loaded = await loadServerWorkspace(db, person.id);
    expect(loaded?.products.map((p) => p.id)).toEqual(["rep-b"]);
    expect(loaded?.regimens.map((r) => r.product_id)).toEqual(["rep-b"]);
  });

  it("returns null for an unknown person", async () => {
    expect(await loadServerWorkspace(db, "does-not-exist")).toBeNull();
  });

  it("persists an empty workspace (person with no products)", async () => {
    const ws = emptyWorkspace({
      id: "fx-person-empty-server",
      name: "Test Person",
      created_at: "2026-07-08T00:00:00.000Z",
    });
    await saveServerWorkspace(db, ws, null);
    expect(await loadServerWorkspace(db, ws.person.id)).toEqual(ws);
  });
});

describe("safety model server lifecycle", () => {
  it("round-trips explicit unknowns, inactive state and independent directions", async () => {
    const ws = emptyWorkspace({ id: "safety-person", created_at: "2026-09-04T00:00:00Z" });
    ws.products = [{ ...workspaceFixture.products[0], id: "safety-product", form: null, strength_text: "5 mg / 0.5 mL", strength: { amount: {value: 5, unit: "mg"}, per_quantity: 0.5, per_unit: "mL", confirmed: true }, active: false, facts_confirmed: true }];
    ws.regimens = [{ ...workspaceFixture.regimens[0], product_id: "safety-product", dose_quantity: null, dose_unit: null, schedule: null, prn: null, confirmed: true, prescribed_directions: "Weekly per label", notes: "Not started yet" }];
    await saveServerWorkspace(db, ws);
    expect(await loadServerWorkspace(db, ws.person.id)).toEqual(ws);
    ws.products[0].active = true;
    await saveServerWorkspace(db, ws);
    expect((await loadServerWorkspace(db, ws.person.id))?.products[0].active).toBe(true);
    ws.products = []; ws.regimens = [];
    await saveServerWorkspace(db, ws);
    expect(await loadServerWorkspace(db, ws.person.id)).toEqual(ws);
  });
});
