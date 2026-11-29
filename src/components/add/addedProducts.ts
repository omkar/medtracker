import {
  Product,
  Regimen,
  type ConsumerMedicationBucket,
  type ProductKind,
  type ScheduleKind,
} from "@/lib/schemas";
import { titleCase, type MedSuggestion } from "@/lib/normalize";

/**
 * Local persistence for manually-added products (anonymous-localStorage-first,
 * §7). The add flow writes a `{ product, regimen }` record here; the home/list
 * screen (plan task 2.4) reads the same key. Every record is validated against
 * the §6 Zod schemas before it is stored, so bad data can never reach the list.
 */

export const STORAGE_KEY = "medtracker.products";

export interface AddedProduct {
  product: Product;
  regimen: Regimen;
}

/** What the regimen step collects. All fields optional — the step is skippable. */
export interface RegimenDraft {
  dose_quantity: number | null;
  dose_unit: string | null;
  schedule: ScheduleKind | null;
  /** True when the user skipped or chose "Not sure" — uncertainty is first-class. */
  uncertain: boolean;
}

/** A monotonic-ish id without pulling in a uuid dep for this slice. */
function newId(): string {
  const rand = Math.floor(Math.random() * 1e9).toString(36);
  return `p_${rand}${(globalThis.performance?.now?.() ?? 0).toString(36).replace(".", "")}`;
}

export function buildAddedProduct(
  suggestion: MedSuggestion,
  bucket: ConsumerMedicationBucket,
  draft: RegimenDraft,
): AddedProduct {
  const id = newId();
  const kind: ProductKind = suggestion.kind;
  const form = suggestion.form;

  const product = Product.parse({
    id,
    // "Not sure which one" keeps the plain name; the open question shows as
    // "Release not recorded" on the sheet, never as text inside the name.
    label_name: bucket.user_needs_to_choose_release_profile
      ? `${titleCase(suggestion.generic)}${suggestion.strength ? ` ${suggestion.strength.value} ${suggestion.strength.unit}` : ""}`
      : bucket.display_name,
    kind,
    form,
    facts_confirmed: true,
    strength_text: suggestion.strength ? `${suggestion.strength.value} ${suggestion.strength.unit}` : null,
    brand: null,
    source: "manual",
    consumer_medication_bucket: bucket,
    clinical_substance: null,
    exact_drug_product_candidate: null,
    ingredients: [],
  });

  const regimen = Regimen.parse({
    product_id: id,
    dose_quantity: draft.dose_quantity,
    dose_unit: draft.dose_unit,
    schedule: draft.schedule,
    timing: null,
    prn: draft.schedule === null ? null : draft.schedule === "as_needed",
    confirmed: true,
    notes: draft.uncertain ? "Regimen not confirmed by the user." : null,
    start_date: null,
    prescriber: null,
  });

  return { product, regimen };
}

/** Invalid storage must not be silently replaced by an empty list. */
export function loadAddedProducts(): AddedProduct[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Stored list could not be read. Your saved data has not been changed.");
  return parsed.map(parseRecord);
}

export function parseRecord(value: unknown): AddedProduct {
  const raw = value as AddedProduct;
  const product = Product.parse(raw.product);
  const regimen = Regimen.parse(raw.regimen);
  if (product.id !== regimen.product_id) throw new Error("Medication and regimen IDs must match.");
  return { product, regimen };
}

export function writeAddedProducts(records: AddedProduct[]): AddedProduct[] {
  const valid = records.map(parseRecord);
  if (new Set(valid.map(r => r.product.id)).size !== valid.length) throw new Error("Duplicate medication IDs.");
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
  for (const listener of listeners) listener();
  return valid;
}

/**
 * Snapshot of the stored list for `useSyncExternalStore`. "loading" is the
 * server/hydration snapshot (storage is client-only); "error" means the stored
 * value exists but is unreadable and must be left untouched.
 */
export type AddedProductsSnapshot =
  | { status: "loading" }
  | { status: "ready"; records: AddedProduct[] }
  | { status: "error" };

const LOADING: AddedProductsSnapshot = { status: "loading" };
const listeners = new Set<() => void>();
let cached: { raw: string | null; snapshot: AddedProductsSnapshot } | null = null;

/** Subscribes to writes from this tab and to storage changes from other tabs. */
export function subscribeAddedProducts(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Stable per raw stored value, as `useSyncExternalStore` requires. */
export function getAddedProductsSnapshot(): AddedProductsSnapshot {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (cached?.raw === raw) return cached.snapshot;
  let snapshot: AddedProductsSnapshot;
  try {
    snapshot = { status: "ready", records: loadAddedProducts() };
  } catch {
    snapshot = { status: "error" };
  }
  cached = { raw, snapshot };
  return snapshot;
}

export function getAddedProductsServerSnapshot(): AddedProductsSnapshot {
  return LOADING;
}

export function saveAddedProduct(record: AddedProduct): AddedProduct[] {
  return writeAddedProducts([...loadAddedProducts(), record]);
}

export function updateAddedProduct(record: AddedProduct): AddedProduct[] {
  const records = loadAddedProducts();
  if (!records.some(r => r.product.id === record.product.id)) throw new Error("This item no longer exists. Reload your list.");
  return writeAddedProducts(records.map(r => r.product.id === record.product.id ? record : r));
}

export function deleteAddedProduct(id: string): AddedProduct[] {
  return writeAddedProducts(loadAddedProducts().filter(r => r.product.id !== id));
}
