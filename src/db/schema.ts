/**
 * Drizzle table definitions for the medtracker domain model (docs/PLAN.md §6).
 *
 * The Zod schemas in `src/lib/schemas` are the single source of truth for the
 * domain *types* (§6, §7); these tables are the Postgres projection of those
 * types. Nested value objects that Zod owns — the three-layer product identity,
 * the recursive ingredient tree, registry reference data, and sheet payloads —
 * are stored as typed `jsonb` columns (`.$type<T>()`) rather than shredded into
 * child tables, so the proprietary-blend invariants (rules 1–2) keep being
 * enforced by the one shared Zod schema wherever the data crosses the boundary,
 * and a sheet snapshot stays a frozen, reproducible blob (rules 3, 10). The
 * top-level entities each get their own table with the scalar fields that are
 * worth querying.
 *
 * ISO datetime/date fields the domain types express as strings are stored as
 * `text` so a save→load round-trip returns exactly the Zod-typed string, not a
 * driver `Date`. Auth tables (Better Auth's `Date` columns) live in
 * `./auth-schema` and use real `timestamp` columns.
 */
import {
  boolean,
  doublePrecision,
  jsonb,
  pgTable,
  text,
} from "drizzle-orm/pg-core";

import type {
  ConsumerMedicationBucket,
  ClinicalSubstance,
  ExactDrugProductCandidate,
  ExtractionProvenance,
  ExtractionValidationFlag,
  IngredientNode,
  InteractionSeverity,
  NutrientReference,
  ProductKind,
  ProductSource,
  RegimenTiming,
  RegistryKind,
  ScheduleKind,
  SheetSnapshotPayload,
  SignificanceTier,
  SubstanceRegistryEntry,
} from "../lib/schemas/index";

import { user } from "./auth-schema";

/**
 * `person` — profile placeholder (§6). One per user in the MVP; the entity
 * exists from day 1 so multi-profile can ship later (§9 resolved decision 2).
 * `userId` is null for rows that originated anonymously in localStorage and
 * were later synced up on sign-in (§7 hybrid persistence).
 */
export const person = pgTable("person", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  name: text("name"),
  createdAt: text("created_at").notNull(),
});

/**
 * `product` — something the person takes (§6). Core display/classification
 * fields are columns; the three identity layers and the ingredient tree are
 * jsonb owned by the shared Zod schema.
 */
export const product = pgTable("product", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .notNull()
    .references(() => person.id, { onDelete: "cascade" }),
  labelName: text("label_name").notNull(),
  kind: text("kind").$type<ProductKind>().notNull(),
  form: text("form"),
  strengthText: text("strength_text"),
  strength: jsonb("strength").$type<import("@/lib/schemas/product").ProductStrength>(),
  serving: jsonb("serving").$type<import("@/lib/schemas/product").ServingBasis>(),
  active: boolean("active").notNull().default(true),
  factsConfirmed: boolean("facts_confirmed").notNull().default(false),
  brand: text("brand"),
  source: text("source").$type<ProductSource>().notNull(),
  labelReference: jsonb("label_reference").$type<import("@/lib/schemas/product").LabelReference>(),
  bottleCheck: jsonb("bottle_check").$type<import("@/lib/schemas/product").BottleCheck>(),
  consumerMedicationBucket: jsonb("consumer_medication_bucket")
    .$type<ConsumerMedicationBucket>()
    .notNull(),
  clinicalSubstance: jsonb("clinical_substance").$type<ClinicalSubstance>(),
  exactDrugProductCandidate: jsonb(
    "exact_drug_product_candidate",
  ).$type<ExactDrugProductCandidate>(),
  ingredients: jsonb("ingredients")
    .$type<IngredientNode[]>()
    .notNull()
    .default([]),
});

/**
 * `regimen` — how a product is taken (§6). One per product, so `product_id` is
 * the primary key.
 */
export const regimen = pgTable("regimen", {
  productId: text("product_id")
    .primaryKey()
    .references(() => product.id, { onDelete: "cascade" }),
  doseQuantity: doublePrecision("dose_quantity"),
  doseUnit: text("dose_unit"),
  schedule: text("schedule").$type<ScheduleKind>(),
  scheduleNote: text("schedule_note"),
  timing: text("timing").$type<RegimenTiming>(),
  prn: boolean("prn"),
  confirmed: boolean("confirmed").notNull().default(false),
  prescribedDirections: text("prescribed_directions"),
  notes: text("notes"),
  startDate: text("start_date"),
  prescriber: text("prescriber"),
});

/**
 * `substance_registry` — §4.3 curated seed. User data never edits it; it ships
 * from in-repo seed files (`normalized_name` is the natural key).
 */
export const substanceRegistry = pgTable("substance_registry", {
  normalizedName: text("normalized_name").primaryKey(),
  aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
  kind: text("kind").$type<RegistryKind>().notNull(),
  defaultTier: text("default_tier").$type<SignificanceTier>().notNull(),
  flags: jsonb("flags").$type<SubstanceRegistryEntry["flags"]>().notNull(),
  nutrient: jsonb("nutrient").$type<NutrientReference>(),
});

/**
 * `interaction_rule` — curated seed only in MVP (§6, §8). Neutral,
 * clinician-verification language; a plain table, never assumed to be a graph.
 * The Zod rule has no id of its own, so a surrogate id keys the table.
 */
export const interactionRule = pgTable("interaction_rule", {
  id: text("id").primaryKey(),
  substanceA: text("substance_a").notNull(),
  substanceB: text("substance_b").notNull(),
  severity: text("severity").$type<InteractionSeverity>().notNull(),
  citation: text("citation").notNull(),
  clinicianNote: text("clinician_note").notNull(),
});

/**
 * `sheet_snapshot` — frozen JSON of a generated Doctor Sheet (§5.4, §6). The
 * fully-resolved payload is stored so the sheet reproduces identically even
 * after the registry changes (validation rules 3, 10).
 */
export const sheetSnapshot = pgTable("sheet_snapshot", {
  id: text("id").primaryKey(),
  personId: text("person_id")
    .notNull()
    .references(() => person.id, { onDelete: "cascade" }),
  generatedAt: text("generated_at").notNull(),
  payload: jsonb("payload").$type<SheetSnapshotPayload>().notNull(),
});

/**
 * `label_extraction` — raw structured extraction + validation flags +
 * provenance (§6). SAFETY (§8): provenance keeps only an image hash + model +
 * prompt version — never the image, never PHI.
 */
export const labelExtraction = pgTable("label_extraction", {
  id: text("id").primaryKey(),
  personId: text("person_id").references(() => person.id, {
    onDelete: "set null",
  }),
  extractedAt: text("extracted_at").notNull(),
  ingredients: jsonb("ingredients").$type<IngredientNode[]>().notNull(),
  overallConfidence: doublePrecision("overall_confidence").notNull(),
  validationFlags: jsonb("validation_flags")
    .$type<ExtractionValidationFlag[]>()
    .notNull()
    .default([]),
  provenance: jsonb("provenance").$type<ExtractionProvenance>().notNull(),
});

export * from "./auth-schema";
