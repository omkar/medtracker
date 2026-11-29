"use client";

import { productDisplayName } from "@/lib/dose";
import { useEffect, useRef } from "react";
import type { AddedProduct } from "@/components/add/addedProducts";
import { LabelSource } from "@/components/labels/LabelSource";
import { productStrengthLabel } from "@/lib/dose";
import { pluralUnit, releaseApplies } from "@/lib/forms";
import { bottleCheckNote, bottleCheckedText } from "@/lib/labels/bottle";
import { formatAmount } from "@/lib/totals/format";
import type { IngredientNode } from "@/lib/schemas";
import {
  KIND_LABEL,
  RELEASE_LABEL,
  hasReleaseUncertainty,
  regimenSummary,
} from "./format";

/** "Magnesium Glycinate 300 mg · Vitamin D3 25 mcg · 2 more" per label serving, amounts as printed. */
function ingredientSummary(nodes: readonly IngredientNode[]): string {
  const shown = nodes.slice(0, 3).map((node) =>
    node.amount.value !== null && node.amount.unit !== null ? `${node.name} ${formatAmount(node.amount.value, node.amount.unit, node.amount_basis)}` : node.name);
  const more = nodes.length - shown.length;
  return `${shown.join(" · ")}${more > 0 ? ` · ${more} more` : ""} (per serving)`;
}

/**
 * The detail view for a selected product: the desktop side rail, or expanded
 * under its row on narrow screens (§5.5 dual layout). Shows the consumer
 * bucket, regimen, and any preserved uncertainty (§5.1, §5.5).
 */
export function ProductDetail({
  record,
  onClose,
  underRow = false,
}: {
  record: AddedProduct;
  onClose: () => void;
  /** Opened under its own row, which already shows the name. */
  underRow?: boolean;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, [record.product.id]);
  const { product, regimen } = record;
  const releaseUnsure = hasReleaseUncertainty(record);
  const bottleNote = bottleCheckNote(product, "your bottle");
  const checkedText = bottleCheckedText(product);
  const supplement = product.kind === "supplement";
  const serving = product.serving;
  const facts: Array<[string, string]> = [["How you take it", regimenSummary(record)]];
  if (supplement) {
    // A supplement has no strength or release profile: its facts are the label
    // serving and what is in it.
    const strength = productStrengthLabel(product);
    if (strength) facts.push(["Strength", strength]);
    facts.push(["Serving on the label", serving?.quantity !== null && serving?.quantity !== undefined && serving.unit ? `${serving.quantity} ${pluralUnit(serving.unit, serving.quantity)}` : "Not recorded"]);
    facts.push(["Form", product.form ?? "Not recorded"]);
  } else {
    facts.push(["Strength", productStrengthLabel(product) ?? "Not recorded"]);
    facts.push(["Form", product.form ?? "Not recorded"]);
    if (releaseApplies(product)) facts.push(["Release", releaseUnsure ? "Not sure" : RELEASE_LABEL[product.consumer_medication_bucket.release_bucket] ?? product.consumer_medication_bucket.release_bucket]);
  }
  if (regimen.prescribed_directions) facts.push(["Prescribed", regimen.prescribed_directions]);
  if (regimen.notes) facts.push(["Actual use / notes", regimen.notes]);
  if (product.ingredients.length) facts.push(["Ingredients", supplement ? ingredientSummary(product.ingredients) : `${product.ingredients.length} recorded`]);

  return (
    <div data-testid="detail-body" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 ref={titleRef} tabIndex={-1} className={underRow ? "sr-only" : "break-words text-lg font-semibold text-foreground outline-none"}>
            {productDisplayName(product)}
          </h3>
          <p className="text-sm text-muted-foreground">{KIND_LABEL[product.kind]}{product.brand ? ` · ${product.brand}` : ""}</p>
        </div>
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-md text-xl text-muted-foreground hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ×
        </button>
      </div>

      {!product.facts_confirmed && <p className="text-sm text-muted-foreground">Facts not confirmed: check the name, strength and ingredient amounts against the label.</p>}
      {bottleNote && <p className="text-sm text-muted-foreground" data-testid="bottle-unchecked-detail">These amounts are {bottleNote}. Labels change between printings.</p>}
      {checkedText && <p className="text-sm text-muted-foreground" data-testid="bottle-checked-detail">{checkedText}</p>}
      <dl className="flex flex-col divide-y divide-border text-sm">
        {facts.map(([term, value]) => (
          <div key={term} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 py-2">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="break-words text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      {product.label_reference && (
        <LabelSource
          key={product.id}
          testId="saved-label"
          lead="Added from"
          id={product.label_reference.id}
          entryDate={product.label_reference.entry_date}
          name={product.label_name}
        />
      )}
    </div>
  );
}
