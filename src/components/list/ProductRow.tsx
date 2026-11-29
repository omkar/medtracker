"use client";

import type { AddedProduct } from "@/components/add/addedProducts";
import { productDisplayName } from "@/lib/dose";
import {
  hasRegimenUncertainty,
  hasReleaseUncertainty,
  regimenSummary,
} from "./format";
import { unknownReleaseNote } from "@/lib/sheet/model";
import { bottleCheckNote } from "@/lib/labels/bottle";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * One product row on My list (§5.4). Every product gets a row; nothing is
 * demoted off the list (§4.1). The section heading already says what kind it
 * is, so the row carries only the name, the directions and any open question,
 * in plain muted text (§7.3: never alarm colors).
 */
export function ProductRow({
  record,
  selected,
  onSelect,
}: {
  record: AddedProduct;
  selected: boolean;
  onSelect: () => void;
}) {
  const releaseUnsure = hasReleaseUncertainty(record);
  const regimenUnsure = hasRegimenUncertainty(record);
  const { product } = record;
  const name = productDisplayName(product);
  const brand = product.brand && !name.toLowerCase().includes(product.brand.toLowerCase()) ? product.brand : null;
  const summary = regimenSummary(record);
  const bottleNote = bottleCheckNote(product, "your bottle");
  // Each open question is said once: the direction line already names missing
  // directions and unconfirmed details, so the line under it adds only what it does not.
  const notes = [
    releaseUnsure ? <span key="r" data-testid="uncertainty-release">{capitalize(unknownReleaseNote(product))}</span> : null,
    !product.facts_confirmed && !summary.includes("not confirmed") ? <span key="f">Facts not confirmed</span> : null,
    bottleNote ? <span key="b" data-testid="bottle-unchecked">{capitalize(bottleNote)}</span> : null,
  ].filter(Boolean);

  return (
    <button
      type="button"
      aria-pressed={selected}
      data-testid="product-row"
      data-product-id={product.id}
      data-kind={product.kind}
      onClick={onSelect}
      className={
        "group relative flex w-full items-center gap-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
        // The open row is marked by a rule in the gutter, not by recolouring its text.
        (selected ? "before:absolute before:inset-y-2 before:-left-3 before:w-0.5 before:rounded-full before:bg-primary" : "hover:bg-surface-hover") +
        (product.active ? "" : " opacity-75")
      }
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="min-w-0 break-words font-semibold text-foreground">
          {name}
          {brand && <span className="font-normal text-muted-foreground"> {brand}</span>}
        </span>
        <span className="text-sm text-muted-foreground" data-testid={regimenUnsure ? "uncertainty-regimen" : undefined}>{summary}</span>
        {notes.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {notes.flatMap((item, i) => (i ? [" · ", item] : [item]))}
          </span>
        )}
      </span>
      <span
        aria-hidden
        className={"shrink-0 text-muted-foreground transition-transform " + (selected ? "" : "group-hover:translate-x-0.5")}
      >
        ›
      </span>
    </button>
  );
}
