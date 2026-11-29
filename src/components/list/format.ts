import { doseSummary } from "@/lib/dose";
import type { AddedProduct } from "@/components/add/addedProducts";
import type { ProductKind } from "@/lib/schemas";
import { releaseApplies } from "@/lib/forms";
import { needsBottleCheck } from "@/lib/labels/bottle";

/**
 * Display helpers for the home/list screen (§5.4, §5.5). Consumer-facing
 * language only; uncertainty is shown, never hidden (§8).
 */

export const KIND_LABEL: Record<ProductKind, string> = {
  rx: "Prescription",
  otc_drug: "OTC",
  supplement: "Supplement",
};

export function regimenSummary({ product, regimen }: AddedProduct): string {
  return doseSummary(product, regimen);
}

/** Whether this product carries an unresolved release profile (§5.1, rule 6). */
export function hasReleaseUncertainty({ product }: AddedProduct): boolean {
  return releaseApplies(product) && product.consumer_medication_bucket.user_needs_to_choose_release_profile;
}

/** Whether the user skipped / left the regimen unconfirmed (§5.5). */
export function hasRegimenUncertainty({ regimen }: AddedProduct): boolean {
  return !regimen.confirmed || regimen.dose_quantity === null || regimen.dose_unit === null || regimen.schedule === null;
}

/** Whether any recorded fact still needs the person to confirm it. */
export function needsReview(record: AddedProduct): boolean {
  return (
    !record.product.facts_confirmed ||
    // A database label nobody compared with the bottle is a detail to confirm.
    needsBottleCheck(record.product) ||
    hasReleaseUncertainty(record) ||
    hasRegimenUncertainty(record)
  );
}

/** Human labels for release buckets; `unknown` reads as the honest "Not sure". */
export const RELEASE_LABEL: Record<string, string> = {
  standard: "Standard",
  extended_release: "Extended-release",
  delayed_release: "Delayed-release",
  enteric_coated: "Enteric-coated",
  liquid: "Liquid",
  unknown: "Not sure",
};
