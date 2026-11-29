/**
 * A synthetic `Workspace` fixture for round-trip tests (§8: no PHI). Built from
 * the shared product/regimen fixtures (`src/lib/fixtures`) so it exercises the
 * full range the schema must persist — including the proprietary-blend product
 * whose invariants must survive a store→load cycle.
 */
import { productFixtures } from "../fixtures/products";
import { regimenFixtures } from "../fixtures/regimens";

import { Workspace } from "./workspace";

export const workspaceFixture: Workspace = Workspace.parse({
  person: {
    id: "fx-person-1",
    name: null,
    created_at: "2026-07-08T00:00:00.000Z",
  },
  products: productFixtures,
  regimens: regimenFixtures,
});
