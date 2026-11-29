import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  account,
  interactionRule,
  labelExtraction,
  person,
  product,
  regimen,
  session,
  sheetSnapshot,
  substanceRegistry,
  user,
  verification,
} from "./schema";

/**
 * Schema-shape smoke tests (§6): the Drizzle projection carries every §6 entity
 * plus the Better Auth tables, and the key relationships/keys are what the
 * persistence layer relies on. Guards against a table being dropped or a key
 * column being renamed.
 */
describe("domain schema covers all §6 entities", () => {
  const domainTables = {
    person,
    product,
    regimen,
    substance_registry: substanceRegistry,
    interaction_rule: interactionRule,
    sheet_snapshot: sheetSnapshot,
    label_extraction: labelExtraction,
  };

  it("declares a table per §6 entity with the expected SQL name", () => {
    expect(getTableName(person)).toBe("person");
    expect(getTableName(product)).toBe("product");
    expect(getTableName(regimen)).toBe("regimen");
    expect(getTableName(substanceRegistry)).toBe("substance_registry");
    expect(getTableName(interactionRule)).toBe("interaction_rule");
    expect(getTableName(sheetSnapshot)).toBe("sheet_snapshot");
    expect(getTableName(labelExtraction)).toBe("label_extraction");
    expect(Object.keys(domainTables)).toHaveLength(7);
  });

  it("ships the person entity from day 1 with an optional user link (§9.2)", () => {
    const cols = getTableColumns(person);
    expect(Object.keys(cols).sort()).toEqual(
      ["createdAt", "id", "name", "userId"].sort(),
    );
    expect(cols.id.primary).toBe(true);
    // name is optional (§8 — only a self-entered label), userId nullable
    // (anonymous localStorage rows sync up later, §7).
    expect(cols.name.notNull).toBe(false);
    expect(cols.userId.notNull).toBe(false);
  });

  it("keys a regimen by its product (one regimen per product, §6)", () => {
    const cols = getTableColumns(regimen);
    expect(cols.productId.primary).toBe(true);
  });

  it("stores the three identity layers + ingredient tree as jsonb on product", () => {
    const cols = getTableColumns(product);
    for (const key of [
      "consumerMedicationBucket",
      "clinicalSubstance",
      "exactDrugProductCandidate",
      "ingredients",
    ] as const) {
      expect(cols[key].dataType).toBe("json");
    }
  });
});

describe("Better Auth tables (§7, resolved decision 1)", () => {
  it("declares the four core auth tables", () => {
    expect(getTableName(user)).toBe("user");
    expect(getTableName(session)).toBe("session");
    expect(getTableName(account)).toBe("account");
    expect(getTableName(verification)).toBe("verification");
  });

  it("gives user a unique email (Better Auth requirement)", () => {
    const cols = getTableColumns(user);
    expect(cols.email.isUnique).toBe(true);
  });
});
