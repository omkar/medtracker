/**
 * Server-backed persistence for signed-in users (§7 hybrid: signed-in → server
 * autosave). Written against the driver-agnostic `Db` handle so production
 * (Neon HTTP) and the offline round-trip test (PGlite) run the same code.
 *
 * Save is a full replace of the person's list inside one transaction: the
 * workspace the client holds is authoritative, so we upsert the person and
 * swap their products/regimens wholesale. Deleting the products cascades to
 * their regimens (FK `onDelete: cascade`), keeping the two in step.
 *
 * Row⇄domain mapping is explicit because the tables use camelCase Drizzle keys
 * while the domain types (the shared Zod schemas) use snake_case. Every load
 * re-parses through `Workspace`, so what comes back is guaranteed schema-valid
 * (and the blend invariants in the jsonb trees are re-checked).
 */
import { eq, inArray } from "drizzle-orm";

import type { Person } from "../schemas/person";
import { Product } from "../schemas/product";
import { Regimen } from "../schemas/regimen";
import type { Db } from "../../db/client";
import { person, product, regimen } from "../../db/schema";

import { Workspace } from "./workspace";

type PersonRow = typeof person.$inferSelect;
type ProductRow = typeof product.$inferSelect;
type RegimenRow = typeof regimen.$inferSelect;

// --- domain → row -----------------------------------------------------------

function personToRow(p: Person, userId: string | null): typeof person.$inferInsert {
  return { id: p.id, userId, name: p.name, createdAt: p.created_at };
}

function productToRow(p: Product, personId: string): typeof product.$inferInsert {
  return {
    id: p.id,
    personId,
    labelName: p.label_name,
    kind: p.kind,
    form: p.form,
    strengthText: p.strength_text,
    strength: p.strength,
    serving: p.serving,
    active: p.active,
    factsConfirmed: p.facts_confirmed,
    brand: p.brand,
    source: p.source,
    labelReference: p.label_reference,
    bottleCheck: p.bottle_check,
    consumerMedicationBucket: p.consumer_medication_bucket,
    clinicalSubstance: p.clinical_substance,
    exactDrugProductCandidate: p.exact_drug_product_candidate,
    ingredients: p.ingredients,
  };
}

function regimenToRow(r: Regimen): typeof regimen.$inferInsert {
  return {
    productId: r.product_id,
    doseQuantity: r.dose_quantity,
    doseUnit: r.dose_unit,
    schedule: r.schedule,
    scheduleNote: r.schedule_note,
    timing: r.timing,
    prn: r.prn,
    confirmed: r.confirmed,
    prescribedDirections: r.prescribed_directions,
    notes: r.notes,
    startDate: r.start_date,
    prescriber: r.prescriber,
  };
}

// --- row → domain -----------------------------------------------------------

function rowToPerson(row: PersonRow): Person {
  return { id: row.id, name: row.name, created_at: row.createdAt };
}

function rowToProduct(row: ProductRow): Product {
  return Product.parse({
    id: row.id,
    label_name: row.labelName,
    kind: row.kind,
    form: row.form,
    strength_text: row.strengthText,
    strength: row.strength,
    serving: row.serving,
    active: row.active,
    facts_confirmed: row.factsConfirmed,
    brand: row.brand,
    source: row.source,
    label_reference: row.labelReference,
    bottle_check: row.bottleCheck,
    consumer_medication_bucket: row.consumerMedicationBucket,
    clinical_substance: row.clinicalSubstance,
    exact_drug_product_candidate: row.exactDrugProductCandidate,
    ingredients: row.ingredients,
  });
}

function rowToRegimen(row: RegimenRow): Regimen {
  return Regimen.parse({
    product_id: row.productId,
    dose_quantity: row.doseQuantity,
    dose_unit: row.doseUnit,
    schedule: row.schedule,
    schedule_note: row.scheduleNote,
    timing: row.timing,
    prn: row.prn,
    confirmed: row.confirmed,
    prescribed_directions: row.prescribedDirections,
    notes: row.notes,
    start_date: row.startDate,
    prescriber: row.prescriber,
  });
}

// --- public API -------------------------------------------------------------

/**
 * Autosave a signed-in user's workspace. `userId` links the person row to the
 * authenticated Better Auth user (null keeps an anonymous person unlinked).
 */
export async function saveServerWorkspace(
  db: Db,
  workspace: Workspace,
  userId: string | null = null,
): Promise<void> {
  const valid = Workspace.parse(workspace);
  await db.transaction(async (tx) => {
    await tx
      .insert(person)
      .values(personToRow(valid.person, userId))
      .onConflictDoUpdate({
        target: person.id,
        set: { userId, name: valid.person.name, createdAt: valid.person.created_at },
      });

    // Replace the person's list wholesale; deleting products cascades regimens.
    await tx.delete(product).where(eq(product.personId, valid.person.id));

    if (valid.products.length > 0) {
      await tx
        .insert(product)
        .values(valid.products.map((p) => productToRow(p, valid.person.id)));
    }
    if (valid.regimens.length > 0) {
      await tx.insert(regimen).values(valid.regimens.map(regimenToRow));
    }
  });
}

/** Load a signed-in user's workspace by person id, or `null` if absent. */
export async function loadServerWorkspace(
  db: Db,
  personId: string,
): Promise<Workspace | null> {
  const personRows = await db
    .select()
    .from(person)
    .where(eq(person.id, personId));
  const personRow = personRows[0];
  if (!personRow) return null;

  const productRows = await db
    .select()
    .from(product)
    .where(eq(product.personId, personId));
  const productIds = productRows.map((row) => row.id);

  const regimenRows =
    productIds.length > 0
      ? await db
          .select()
          .from(regimen)
          .where(inArray(regimen.productId, productIds))
      : [];

  return Workspace.parse({
    person: rowToPerson(personRow),
    products: productRows.map(rowToProduct),
    regimens: regimenRows.map(rowToRegimen),
  });
}
