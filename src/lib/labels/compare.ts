import type { IngredientNode, LabelExtraction, Product, ServingBasis } from "@/lib/schemas";
import type { LabelEvidence, LineBox } from "@/lib/extraction/types";
import { defaultRegistryIndex, lookupSubstance, type RegistryIndex } from "@/lib/registry";
import { convertAmount } from "@/lib/tiers/units";

/**
 * A database label against the person's own photos of their bottle (docs/
 * CLINICAL_DATA.md, "Checking a label against the bottle").
 *
 * A database label is one printing of a product. This module lines its facts
 * panel up with what the photos show and reports only what differs, so the
 * person settles a handful of lines instead of proofreading the whole label:
 *
 *   - `amount`: a line on both, with different amounts;
 *   - `added`: a line on the bottle the database label does not have;
 *   - `missing`: a line on the database label the photos do not show, which
 *     the person must answer for (gone from the bottle, or out of frame);
 *   - `unread`: a line the photos show, whose amount could not be read;
 *   - `serving`: a different serving size, which every amount is stated per;
 *   - `other_added`: names on the bottle's "other ingredients" list that the
 *     database label does not have;
 *   - `other_unseen`: names on the label's "other ingredients" list that no
 *     photo shows. That list wraps around the bottle in small print, so a photo
 *     usually cuts part of it off: these names are kept unless the person says
 *     they are gone.
 *
 * Pure and deterministic. Nothing is inferred: a line the photos do not show
 * is reported, never assumed gone, and an amount that could not be read is
 * never replaced by a guess. Lines pair by exact name, then by registry
 * substance, then by one name containing the other's words; anything looser
 * could pair two different ingredients.
 */

/** One photo's read, as `/api/extract` answers it. */
export interface PhotoRead {
  extraction: LabelExtraction;
  evidence: LabelEvidence;
}

/** One line as the person's photos show it. */
export interface BottleLine {
  node: IngredientNode;
  /** Which photo it was read from (index into the photos given). */
  photo: number;
  /** Where it sits in that photo, when the reader could place it. */
  box: LineBox | null;
}

/** What all the photos of one bottle show, each line once. */
export interface BottleReading {
  serving: { quantity: number | null; unit: string | null } | null;
  lines: BottleLine[];
}

export type LabelDifference =
  | { kind: "serving"; id: string; label: ServingBasis | null; bottle: ServingBasis }
  | { kind: "amount"; id: string; index: number; label: IngredientNode; bottle: BottleLine }
  | { kind: "unread"; id: string; index: number; label: IngredientNode; bottle: BottleLine }
  | { kind: "added"; id: string; bottle: BottleLine }
  | { kind: "missing"; id: string; index: number; label: IngredientNode }
  | { kind: "other_added"; id: string; bottle: IngredientNode[] }
  | { kind: "other_unseen"; id: string; indexes: number[]; label: IngredientNode[] };

export interface LabelComparison {
  differences: LabelDifference[];
  /** Facts-panel lines on the database label. */
  labelLines: number;
  /** How many of them the photos show with the same amount. */
  same: number;
  /**
   * The photos seem to show only part of the panel (most of the label's lines
   * are absent), so "missing" more likely means "not photographed".
   */
  partial: boolean;
}

/** Whether to take the bottle's side of a difference or keep the label's. */
export type Choice = "bottle" | "label";

/** Below this a read amount is treated as not read (the §6 rule 5 threshold). */
const READ_CONFIDENCE = 0.6;
/** Amounts within half a percent are the same figure, rounded differently. */
const TOLERANCE = 0.005;

function baseName(name: string): string {
  return name.toLowerCase().replace(/\([^)]*\)/gu, " ").replace(/[^a-z0-9]+/gu, " ").trim();
}

function words(name: string): string[] {
  return baseName(name).split(" ").filter(Boolean);
}

/** One name's words all appear in the other's, with at least one real word between them. */
function nameContains(a: string, b: string): boolean {
  const [short, long] = words(a).length <= words(b).length ? [words(a), words(b)] : [words(b), words(a)];
  return short.some((word) => word.length >= 4) && short.every((word) => long.includes(word));
}

const hasAmount = (node: IngredientNode) => node.amount.value !== null && node.amount.unit !== null;

/** The amount was printed where the photo could not make it out. */
function unread(node: IngredientNode): boolean {
  if (hasAmount(node)) return node.confidence < READ_CONFIDENCE;
  return node.quantity_status === "unreadable" || node.quantity_status === "unit_unmapped" || node.confidence < READ_CONFIDENCE;
}

/**
 * Whether two lines state the same amount. Mass units convert freely, and a
 * nutrient the registry knows in two units (vitamin D: 40 IU = 1 mcg) converts
 * by its own factor; anything else compares only in the same unit.
 */
function sameAmount(label: IngredientNode, bottle: IngredientNode, index: RegistryIndex): boolean {
  if (!hasAmount(label) || !hasAmount(bottle)) return !hasAmount(label) && !hasAmount(bottle);
  if ((label.amount_basis ?? null) !== (bottle.amount_basis ?? null)) return false;
  const entry = lookupSubstance(index, label.matched_registry_substance ?? bottle.matched_registry_substance);
  const converted = convertAmount(bottle.amount, label.amount.unit!, entry?.nutrient?.unit_conversions ?? []);
  if (converted === null) return false;
  const expected = label.amount.value!;
  return Math.abs(converted - expected) <= Math.max(Math.abs(expected), Math.abs(converted)) * TOLERANCE;
}

/**
 * Every photo's lines as one reading. A wrap-around label takes two or three
 * photos that overlap, so a line seen twice is kept once: the read that made
 * out its amount, else the surer one.
 */
export function mergeReads(reads: readonly PhotoRead[]): BottleReading {
  const lines: BottleLine[] = [];
  reads.forEach((read, photo) => {
    read.extraction.ingredients.forEach((node, i) => {
      const line: BottleLine = { node, photo, box: read.evidence.boxes[String(i)] ?? null };
      const twin = lines.findIndex((seen) =>
        seen.photo !== photo && seen.node.label_section === node.label_section && baseName(seen.node.name) === baseName(node.name));
      if (twin === -1) {
        lines.push(line);
        return;
      }
      const seen = lines[twin]!;
      const better = unread(seen.node) !== unread(node) ? unread(seen.node) : node.confidence > seen.node.confidence;
      if (better) lines[twin] = line;
    });
  });
  const serving = reads.map((read) => read.evidence.serving).find((s) => s && s.quantity !== null && s.unit !== null)
    ?? reads.map((read) => read.evidence.serving).find(Boolean) ?? null;
  return { serving, lines };
}

/** Pair each label line with the bottle line that is the same ingredient, or null. */
function pair(label: readonly IngredientNode[], bottle: readonly BottleLine[]): Array<number | null> {
  const pairs: Array<number | null> = label.map(() => null);
  const taken = new Set<number>();
  const pass = (same: (a: IngredientNode, b: IngredientNode) => boolean, unique = false) => {
    label.forEach((node, i) => {
      if (pairs[i] !== null) return;
      const candidates = bottle.flatMap((line, j) => (!taken.has(j) && same(node, line.node) ? [j] : []));
      if (candidates.length === 0 || (unique && candidates.length > 1)) return;
      pairs[i] = candidates[0]!;
      taken.add(candidates[0]!);
    });
  };
  pass((a, b) => baseName(a.name) === baseName(b.name));
  pass((a, b) => a.matched_registry_substance !== null && a.matched_registry_substance === b.matched_registry_substance);
  // Looser, so only when exactly one line could be meant.
  pass((a, b) => nameContains(a.name, b.name), true);
  return pairs;
}

const sameServing = (a: ServingBasis | null, b: ServingBasis) => a !== null && a.quantity === b.quantity && a.unit === b.unit;

/** A plural as its singular ("triglycerides", "starches"), so a list that pluralises is not a different list. */
const singular = (word: string) =>
  /(?:ch|sh|x|ss|z)es$/u.test(word) ? word.slice(0, -2) : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
/** A name for telling two other-ingredient names apart: wording in brackets and a plural are not a difference. */
const otherKey = (name: string) => words(name).map(singular).join(" ");

/**
 * The two "other ingredients" lists, name by name: which of the label's names
 * (by position among its ingredients) no photo shows, and which of the
 * bottle's the label does not have. "Ascorbic Acid (Vit. C)" is "Ascorbic Acid
 * (Vitamin C)", and "Cellulose (Plant Origin)" is "Cellulose".
 */
function pairOther(label: ReadonlyArray<readonly [number, IngredientNode]>, bottle: readonly IngredientNode[]): { unseen: Array<readonly [number, IngredientNode]>; added: IngredientNode[] } {
  const seen = new Set<number>();
  const taken = new Set<number>();
  const pass = (same: (a: string, b: string) => boolean) => {
    bottle.forEach((node, j) => {
      if (taken.has(j)) return;
      const at = label.findIndex(([, mine], i) => !seen.has(i) && same(mine.name, node.name));
      if (at === -1) return;
      seen.add(at);
      taken.add(j);
    });
  };
  pass((a, b) => otherKey(a) === otherKey(b));
  pass((a, b) => nameContains(otherKey(a), otherKey(b)));
  // The same name read from two photos is one name.
  const keys = new Set(bottle.filter((_, j) => taken.has(j)).map((node) => otherKey(node.name)));
  const added: IngredientNode[] = [];
  bottle.forEach((node, j) => {
    if (taken.has(j) || keys.has(otherKey(node.name))) return;
    keys.add(otherKey(node.name));
    added.push(node);
  });
  return { unseen: label.filter((_, i) => !seen.has(i)), added };
}

export function compareWithBottle(
  product: Pick<Product, "ingredients" | "serving">,
  reading: BottleReading,
  index: RegistryIndex = defaultRegistryIndex,
): LabelComparison {
  const differences: LabelDifference[] = [];

  const serving = reading.serving;
  if (serving && serving.quantity !== null && serving.unit !== null) {
    const bottle: ServingBasis = { quantity: serving.quantity, unit: serving.unit };
    if (!sameServing(product.serving, bottle)) differences.push({ kind: "serving", id: "serving", label: product.serving, bottle });
  }

  const active = product.ingredients.flatMap((node, i) => (node.label_section === "active" ? [{ node, index: i }] : []));
  const bottleActive = reading.lines.filter((line) => line.node.label_section === "active");
  const pairs = pair(active.map((line) => line.node), bottleActive);
  let same = 0;
  let missing = 0;
  active.forEach(({ node, index: at }, i) => {
    const j = pairs[i] ?? null;
    if (j === null) {
      missing += 1;
      differences.push({ kind: "missing", id: `missing:${at}`, index: at, label: node });
      return;
    }
    const bottle = bottleActive[j]!;
    if (unread(bottle.node)) differences.push({ kind: "unread", id: `unread:${at}`, index: at, label: node, bottle });
    else if (sameAmount(node, bottle.node, index)) same += 1;
    else differences.push({ kind: "amount", id: `amount:${at}`, index: at, label: node, bottle });
  });
  const paired = new Set(pairs.filter((j) => j !== null));
  bottleActive.forEach((bottle, j) => {
    if (!paired.has(j)) differences.push({ kind: "added", id: `added:${j}`, bottle });
  });

  // The other-ingredients lists are compared name by name, and only when a photo shows one.
  const bottleOther = reading.lines.filter((line) => line.node.label_section === "other").map((line) => line.node);
  if (bottleOther.length > 0) {
    const labelOther = product.ingredients.flatMap((node, i) => (node.label_section === "other" ? [[i, node] as const] : []));
    const { unseen, added } = pairOther(labelOther, bottleOther);
    if (added.length > 0) differences.push({ kind: "other_added", id: "other:added", bottle: added });
    if (unseen.length > 0) differences.push({ kind: "other_unseen", id: "other:unseen", indexes: unseen.map(([i]) => i), label: unseen.map(([, node]) => node) });
  }

  const order: Record<LabelDifference["kind"], number> = { serving: 0, amount: 1, added: 2, missing: 3, unread: 4, other_added: 5, other_unseen: 6 };
  differences.sort((a, b) => order[a.kind] - order[b.kind]);
  return {
    differences,
    labelLines: active.length,
    same,
    partial: active.length >= 4 && missing > active.length * 0.4,
  };
}

/**
 * The side each difference starts on. The bottle wins wherever a photo shows
 * the line. A facts-panel line the photos do not show starts on neither side:
 * it may be gone from the bottle or simply out of frame, and only the person
 * can say which, so the check waits for their answer (`unsettled`). Other
 * ingredients the photos do not show start on the label's side: that list is
 * the part a photo of a round bottle most often cuts off, and keeping a name
 * is the safer mistake than dropping one.
 */
export function defaultChoices(comparison: LabelComparison): Record<string, Choice> {
  return Object.fromEntries(comparison.differences.flatMap((difference) =>
    difference.kind === "unread" || difference.kind === "missing" ? []
      : [[difference.id, difference.kind === "other_unseen" ? "label" : "bottle"] as const]));
}

/** Label lines absent from the photos that the person has not yet answered for. */
export function unsettled(comparison: LabelComparison, choices: Readonly<Record<string, Choice>>): LabelDifference[] {
  return comparison.differences.filter((difference) => difference.kind === "missing" && choices[difference.id] === undefined);
}

/** The number of differences the person chose to settle the bottle's way. */
export function countChanges(comparison: LabelComparison, choices: Readonly<Record<string, Choice>>): number {
  return comparison.differences.filter((difference) => difference.kind !== "unread" && choices[difference.id] === "bottle").length;
}

/**
 * The product's facts after the person settled each difference. A line taken
 * from the bottle is the reader's line whole (its wording, amount and where it
 * came from), keeping the label's registry match when the reader found none.
 * Lines new to the label go at the end of the facts panel, in the bottle's
 * order, and other ingredients new to it at the end of that list. Other
 * ingredients on both keep the label's wording and order.
 */
export function applyBottle(
  product: Pick<Product, "ingredients" | "serving">,
  comparison: LabelComparison,
  choices: Readonly<Record<string, Choice>>,
): Pick<Product, "ingredients" | "serving"> {
  const take = (id: string) => choices[id] === "bottle";
  const replaced = new Map<number, IngredientNode>();
  const removed = new Set<number>();
  const added: IngredientNode[] = [];
  let serving = product.serving;
  const addedOther: IngredientNode[] = [];

  for (const difference of comparison.differences) {
    if (difference.kind === "unread" || !take(difference.id)) continue;
    if (difference.kind === "serving") serving = difference.bottle;
    else if (difference.kind === "amount") {
      replaced.set(difference.index, {
        ...difference.bottle.node,
        matched_registry_substance: difference.bottle.node.matched_registry_substance ?? difference.label.matched_registry_substance,
      });
    } else if (difference.kind === "missing") removed.add(difference.index);
    else if (difference.kind === "added") added.push(difference.bottle.node);
    else if (difference.kind === "other_added") addedOther.push(...difference.bottle);
    else difference.indexes.forEach((index) => removed.add(index));
  }

  const kept = product.ingredients.flatMap((node, i) => (removed.has(i) ? [] : [replaced.get(i) ?? node]));
  const active = [...kept.filter((node) => node.label_section === "active"), ...added];
  return { serving, ingredients: [...active, ...kept.filter((node) => node.label_section === "other"), ...addedOther] };
}
