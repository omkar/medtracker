import type { IngredientNode, Product } from "@/lib/schemas";

function without(value: object, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

function ingredientFacts(node: IngredientNode): Record<string, unknown> {
  return {
    ...without(node, ["provenance", "confidence"]),
    children: node.children.map(ingredientFacts),
  };
}

function identityFacts(product: Product) {
  return {
    ...without(product, ["id", "active", "facts_confirmed", "source", "label_reference", "bottle_check"]),
    strength: product.strength ? without(product.strength, ["confirmed"]) : null,
    consumer_medication_bucket: without(product.consumer_medication_bucket, ["hint", "confidence"]),
    exact_drug_product_candidate: product.exact_drug_product_candidate
      ? without(product.exact_drug_product_candidate, ["normalization_status", "source"])
      : null,
    ingredients: product.ingredients.map(ingredientFacts),
  };
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, nested) =>
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b)))
      : nested,
  );
}

export function hasProductIdentityChanged(initial: Product, draft: Product): boolean {
  return canonical(identityFacts(initial)) !== canonical(identityFacts(draft));
}

export function prepareProductCorrection(initial: Product, draft: Product): Product {
  if (!hasProductIdentityChanged(initial, draft) || (!initial.facts_confirmed && draft.facts_confirmed)) return draft;
  return {
    ...draft,
    facts_confirmed: false,
    exact_drug_product_candidate: draft.exact_drug_product_candidate
      ? { ...draft.exact_drug_product_candidate, normalization_status: "candidate" }
      : null,
  };
}

/**
 * A catalog pick listed as "tablet or capsule" narrowed to the one form the
 * person tapped, with the name changed only by that word. Narrowing chooses
 * between the inherited options rather than contradicting them.
 */
function narrowedForm(initial: Product, draft: Product): Product {
  const options = initial.form?.split(" or ") ?? [];
  if (options.length < 2 || !draft.form || !options.includes(draft.form)) return draft;
  const from = initial.form!;
  const named = (text: string, original: string) => text === original.replace(from, draft.form!);
  if (!named(draft.label_name, initial.label_name) ||
      !named(draft.consumer_medication_bucket.display_name, initial.consumer_medication_bucket.display_name)) return draft;
  return { ...draft, form: from, label_name: initial.label_name,
    consumer_medication_bucket: { ...draft.consumer_medication_bucket, display_name: initial.consumer_medication_bucket.display_name } };
}

/**
 * Whether a record's product facts are the person's own statement: entered by
 * hand or picked from the catalog (`source: "manual"`) and never flagged for
 * review. Editing such a record is still their statement, so it saves like a
 * fresh entry. Extraction drafts and legacy unconfirmed records are inherited
 * facts and go through the correction comparison.
 */
export function isOwnStatement(product: Pick<Product, "source" | "facts_confirmed">): boolean {
  return product.source === "manual" && product.facts_confirmed;
}

/**
 * A fresh entry is the person's own statement of what is on their label: a
 * catalog or registry pick is a starting point they fill in, not inherited
 * fact they are correcting, so nothing they type on `/add` unconfirms the
 * record, and neither does a later edit of a record they made themselves.
 * Extraction and label-database drafts arrive unconfirmed and are confirmed
 * when the person saves them from the editor, which says so above Save; they
 * and legacy records go through the shared correction comparison when edited.
 */
export function prepareEntryProduct(initial: Product, draft: Product, creating: boolean): Product {
  if (creating || isOwnStatement(initial)) return draft;
  return prepareProductCorrection(initial, narrowedForm(initial, draft));
}
