import type { SubstanceRegistryEntry } from "../schemas/registry";
import { curatedRegistry } from "./data";

/**
 * Substance registry lookup (docs/PLAN.md §4.3).
 *
 * The registry is curated seed data; this module turns the flat entry list into
 * a normalized-name/alias index so the placement (§4.1) and tier (§4.2)
 * mechanisms can resolve a `matched_registry_substance` string to its entry.
 * Lookups are case- and whitespace-insensitive over the normalized name and all
 * aliases. The registry itself is never mutated by user data.
 */

export { curatedRegistry } from "./data";

/** Normalize a lookup key: lowercase, collapse internal whitespace, trim. */
export function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/gu, " ");
}

export interface RegistryIndex {
  /** The entries this index was built from, in their original order. */
  readonly entries: readonly SubstanceRegistryEntry[];
  /** normalized key (name or alias) → entry. */
  readonly byKey: ReadonlyMap<string, SubstanceRegistryEntry>;
}

/**
 * Build a lookup index over registry entries. Throws if two entries claim the
 * same normalized name or alias — the seed must be unambiguous so tiering stays
 * deterministic (§4.2 "same inputs → same tier").
 */
export function buildRegistryIndex(
  entries: readonly SubstanceRegistryEntry[] = curatedRegistry,
): RegistryIndex {
  const byKey = new Map<string, SubstanceRegistryEntry>();

  const claim = (rawKey: string, entry: SubstanceRegistryEntry, kind: "name" | "alias") => {
    const key = normalizeKey(rawKey);
    const existing = byKey.get(key);
    if (existing && existing !== entry) {
      throw new Error(
        `Registry key collision on "${key}" (${kind}): "${existing.normalized_name}" vs ` +
          `"${entry.normalized_name}". Registry keys must be unique (§4.3).`,
      );
    }
    byKey.set(key, entry);
  };

  for (const entry of entries) {
    claim(entry.normalized_name, entry, "name");
    for (const alias of entry.aliases) {
      claim(alias, entry, "alias");
    }
  }

  return { entries, byKey };
}

/**
 * Resolve a substance name (a `matched_registry_substance` value or any alias)
 * to its registry entry, or `null` when unmatched (§4.2 rule 7 territory).
 */
export function lookupSubstance(
  index: RegistryIndex,
  name: string | null | undefined,
): SubstanceRegistryEntry | null {
  if (name == null) return null;
  return index.byKey.get(normalizeKey(name)) ?? null;
}

/**
 * The registry substance a label line names, or null when unmatched. Reads
 * the name as printed: "Vitamin D3 (as cholecalciferol)" tries the whole
 * line, then the part before the parenthesis, then the form inside it
 * ("as cholecalciferol" → "cholecalciferol"). Only exact name or alias
 * matches count; nothing fuzzier, because a near miss can be another
 * substance (§4.2 rule 7).
 */
export function matchIngredientName(name: string, index: RegistryIndex = defaultRegistryIndex): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const candidates = [trimmed];
  const outside = trimmed.replace(/\s*\([^)]*\)\s*/gu, " ").trim();
  if (outside && outside !== trimmed) candidates.push(outside);
  for (const [, inside] of trimmed.matchAll(/\(([^)]*)\)/gu)) {
    const form = inside!.replace(/^\s*(as|from)\s+/iu, "").trim();
    if (form) candidates.push(form);
  }
  for (const candidate of candidates) {
    const entry = lookupSubstance(index, candidate);
    if (entry) return entry.normalized_name;
  }
  return null;
}

/** The default index over the full curated seed — the common case. */
export const defaultRegistryIndex: RegistryIndex = buildRegistryIndex();
