/**
 * The `Workspace` — the unit of hybrid persistence (§7): one person plus their
 * medication-reconciliation list (products) and how each is taken (regimens).
 * This is exactly the state a signed-out user holds in localStorage and a
 * signed-in user autosaves to the server, so both stores round-trip this one
 * Zod-validated shape.
 *
 * Composed entirely from the shared `src/lib/schemas` source of truth — no new
 * domain types are introduced here.
 */
import { z } from "zod";

import { Person } from "../schemas/person";
import { Product } from "../schemas/product";
import { Regimen } from "../schemas/regimen";

export const Workspace = z.object({
  person: Person,
  products: Product.array().default([]),
  regimens: Regimen.array().default([]),
}).superRefine((workspace, ctx) => {
  const ids = new Set(workspace.products.map(p => p.id));
  const regimenIds = new Set(workspace.regimens.map(r => r.product_id));
  if (ids.size !== workspace.products.length || regimenIds.size !== workspace.regimens.length || workspace.regimens.some(r => !ids.has(r.product_id))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Products and regimens must have unique, matching IDs." });
  }
});
export type Workspace = z.infer<typeof Workspace>;

/** An empty workspace for a brand-new person (used before anything is added). */
export function emptyWorkspace(person: z.input<typeof Person>): Workspace {
  return Workspace.parse({ person, products: [], regimens: [] });
}
