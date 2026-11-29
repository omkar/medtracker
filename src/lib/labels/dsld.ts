import hsnUltra from "./fixtures/dsld-277703.json" with { type: "json" };
import benfoMax from "./fixtures/dsld-293901.json" with { type: "json" };
import bComplex from "./fixtures/dsld-271359.json" with { type: "json" };

/**
 * NIH Dietary Supplement Label Database (DSLD) client.
 *
 * DSLD is public-domain US government data with a free, keyless API. It is a
 * label *transcription*, not ground truth: entries can carry data-entry errors
 * (Pure Encapsulations Hair/Skin/Nails Ultra lists biotin as 6,000 mg where
 * the printed label says 6,000 mcg), so everything here is a prefill the person
 * checks against their bottle (see `unitCheck.ts`).
 *
 * Responses go through Next's data cache for a day, so a label looked up once
 * is served locally after that. With `LABEL_DATABASE=fixtures` the client
 * answers from the saved labels in ./fixtures and never touches the network
 * (e2e and offline runs, §7).
 */

const API = "https://api.ods.od.nih.gov/dsld/v9";
const CACHE_SECONDS = 60 * 60 * 24;

/** The subset of a DSLD label this app reads. */
export interface DsldQuantity {
  servingSizeOrder: number;
  operator: string;
  quantity: number;
  unit: string;
  dailyValueTargetGroup: Array<{ name: string; operator: string; percent: number | null }>;
}

export interface DsldRow {
  name: string;
  category: string | null;
  ingredientGroup: string | null;
  quantity: DsldQuantity[];
  forms: Array<{ prefix: string | null; name: string }>;
  nestedRows: DsldRow[];
}

export interface DsldLabel {
  id: number;
  fullName: string;
  brandName: string | null;
  upcSku: string | null;
  physicalState: { langualCodeDescription: string } | null;
  servingSizes: Array<{ minQuantity: number; maxQuantity: number; unit: string }>;
  ingredientRows: DsldRow[];
  otheringredients: { ingredients: Array<{ name: string; forms: Array<{ prefix: string | null; name: string }> }> } | null;
  offMarket: number;
  entryDate: string;
}

/** One search hit, as listed under the search box. */
export interface LabelHit {
  id: string;
  name: string;
  brand: string | null;
  entryDate: string;
  offMarket: boolean;
}

const FIXTURES = [hsnUltra, benfoMax, bComplex] as unknown as DsldLabel[];

export function fixtureMode(): boolean {
  return process.env.LABEL_DATABASE === "fixtures";
}

/** DSLD stores UPCs spaced as printed ("7 66298 01357 2"). */
export function formatUpc(digits: string): string | null {
  let d = digits.replace(/\D/gu, "");
  // An EAN-13 with a leading zero is the same code as the 12-digit UPC-A.
  if (d.length === 13 && d.startsWith("0")) d = d.slice(1);
  if (d.length !== 12) return null;
  return `${d[0]} ${d.slice(1, 6)} ${d.slice(6, 11)} ${d[11]}`;
}

/** Whether two barcode numbers, however spaced, are the same UPC. */
export function sameUpc(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a ? formatUpc(a) : null;
  return left !== null && left === (b ? formatUpc(b) : null);
}

/** True when a search box value is a barcode number rather than a name. */
export function looksLikeUpc(query: string): boolean {
  return /^[\d\s-]{12,15}$/u.test(query.trim()) && formatUpc(query) !== null;
}

function toHit(label: Pick<DsldLabel, "fullName" | "brandName" | "entryDate" | "offMarket">, id: string | number): LabelHit {
  return { id: String(id), name: label.fullName, brand: label.brandName, entryDate: label.entryDate, offMarket: label.offMarket === 1 };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { next: { revalidate: CACHE_SECONDS } });
  if (!res.ok) throw new Error(`Label database answered ${res.status}.`);
  return (await res.json()) as T;
}

/**
 * Search by product name, brand, or barcode. On-market labels come first, and
 * a product with several label versions shows only its newest.
 */
export async function searchLabels(query: string, limit = 6): Promise<LabelHit[]> {
  const upc = looksLikeUpc(query) ? formatUpc(query) : null;
  if (fixtureMode()) {
    const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
    return FIXTURES.filter((l) => upc ? sameUpc(l.upcSku, upc) : words.every((w) => `${l.brandName} ${l.fullName}`.toLowerCase().includes(w)))
      .map((l) => toHit(l, l.id));
  }
  const q = upc ? `"${upc}"` : query.trim();
  const data = await getJson<{ hits: Array<{ _id: string; _source: Pick<DsldLabel, "fullName" | "brandName" | "entryDate" | "offMarket"> }> }>(
    `${API}/search-filter?q=${encodeURIComponent(q)}&size=${limit * 3}`,
  );
  const hits = data.hits.map((h) => toHit(h._source, h._id));
  const onMarket = hits.filter((h) => !h.offMarket);
  // Keep the database's relevance order, but only the newest version of each
  // product (Map.set on an existing key keeps its first position).
  const newest = new Map<string, LabelHit>();
  for (const hit of onMarket.length > 0 ? onMarket : hits) {
    const key = `${hit.brand} ${hit.name}`.toLowerCase();
    const prev = newest.get(key);
    if (!prev || hit.entryDate > prev.entryDate) newest.set(key, hit);
  }
  return [...newest.values()].slice(0, limit);
}

export async function getLabel(id: string): Promise<DsldLabel | null> {
  if (!/^\d+$/u.test(id)) return null;
  if (fixtureMode()) return FIXTURES.find((l) => String(l.id) === id) ?? null;
  return getJson<DsldLabel>(`${API}/label/${id}`);
}

export { labelImageUrls, labelPageUrl } from "./urls";
