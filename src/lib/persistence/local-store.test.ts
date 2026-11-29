import { describe, expect, it } from "vitest";

import { workspaceFixture } from "./fixtures";
import {
  clearLocalWorkspace,
  createMemoryStorage,
  loadLocalWorkspace,
  saveLocalWorkspace,
  WORKSPACE_STORAGE_KEY,
} from "./local-store";
import { emptyWorkspace } from "./workspace";

describe("localStorage workspace persistence (signed-out, §7)", () => {
  it("round-trips a workspace: save then load is deep-equal", () => {
    const storage = createMemoryStorage();
    saveLocalWorkspace(workspaceFixture, storage);

    const loaded = loadLocalWorkspace(storage);
    expect(loaded).toEqual(workspaceFixture);
  });

  it("preserves the proprietary-blend product's ingredient tree exactly", () => {
    const storage = createMemoryStorage();
    saveLocalWorkspace(workspaceFixture, storage);

    const loaded = loadLocalWorkspace(storage);
    const blend = loaded?.products.find((p) => p.id === "fx-sleep-blend");
    const original = workspaceFixture.products.find(
      (p) => p.id === "fx-sleep-blend",
    );
    expect(blend).toEqual(original);
    // Blend children keep null amounts (validation rule 2) across the round-trip.
    const blendRoot = blend?.ingredients.find((n) => n.is_proprietary_blend);
    expect(blendRoot?.children.length).toBeGreaterThan(0);
    for (const child of blendRoot?.children ?? []) {
      expect(child.amount.value).toBeNull();
      expect(child.quantity_status).toBe(
        "included_in_parent_total_not_declared",
      );
    }
  });

  it("returns null when nothing is stored", () => {
    const storage = createMemoryStorage();
    expect(loadLocalWorkspace(storage)).toBeNull();
  });

  it("clears the stored workspace", () => {
    const storage = createMemoryStorage();
    saveLocalWorkspace(workspaceFixture, storage);
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).not.toBeNull();

    clearLocalWorkspace(storage);
    expect(loadLocalWorkspace(storage)).toBeNull();
  });

  it("stores an empty workspace for a brand-new person", () => {
    const storage = createMemoryStorage();
    const ws = emptyWorkspace({
      id: "fx-person-empty",
      name: null,
      created_at: "2026-07-08T00:00:00.000Z",
    });
    saveLocalWorkspace(ws, storage);
    expect(loadLocalWorkspace(storage)).toEqual(ws);
  });
});
