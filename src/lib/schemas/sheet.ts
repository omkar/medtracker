import { z } from "zod";
import { AggregationCompleteness, SignificanceTier } from "./enums";
import { Amount, Id, IsoDateTime } from "./common";
import { AmountBasis } from "./ingredient";
import { Product } from "./product";
import { Regimen } from "./regimen";

/**
 * `sheet_snapshot` — a frozen JSON copy of a generated Doctor Sheet (§5.4, §6).
 *
 * A sheet handed to a doctor must be reproducible later even after the list
 * changes and even after the registry updates (validation rules 3/10). The
 * snapshot therefore stores the fully-resolved contributing data, not references
 * that would re-resolve against live registry state.
 */

/** One product's part of a combined total, as the label words it. */
export const SubstanceSource = z.object({
  product_id: Id,
  product_name: z.string().min(1),
  ingredient_name: z.string().min(1),
  /** Daily amount from this product; value null when it cannot be counted. */
  amount: Amount,
  /** Equivalent basis of the amount ("DFE"), else null. */
  amount_basis: AmountBasis.nullable().default(null),
  /**
   * Why the amount is not counted ("amount not stated"); or, beside an amount
   * averaged over days off, how it came about ("on average (65 mg every other
   * day)"); else null.
   */
  note: z.string().min(1).nullable().default(null),
});
export type SubstanceSource = z.infer<typeof SubstanceSource>;

/**
 * A combined daily total for one substance across products (§5.3), as shown in
 * the sheet's "Combined across products" section (docs/CLINICAL_DATA.md).
 */
export const SubstanceTotal = z.object({
  substance: z.string().min(1),
  tier: SignificanceTier,
  /** Null when no amount is quantifiable (e.g. only known from a blend). */
  total: Amount,
  completeness: AggregationCompleteness,
  source_product_count: z.number().int().nonnegative(),
  /** Neutral above-UL flag text, present only when the total crosses the UL (§5.3). */
  above_ul_note: z.string().min(1).nullable().default(null),
  /** The rendered honesty string frozen at generation ("1,500 IU (37.5 mcg)"). */
  display: z.string().min(1).nullable().default(null),
  /** Each product's part, in sheet order. */
  sources: SubstanceSource.array().default([]),
});
export type SubstanceTotal = z.infer<typeof SubstanceTotal>;

export const SheetSnapshotPayload = z.object({
  person_name: z.string().min(1).nullable().default(null),
  product_count: z.number().int().nonnegative(),
  products: Product.array(),
  regimens: Regimen.array(),
  substance_totals: SubstanceTotal.array().default([]),
});
export type SheetSnapshotPayload = z.infer<typeof SheetSnapshotPayload>;

export const SheetSnapshot = z.object({
  id: Id,
  generated_at: IsoDateTime,
  payload: SheetSnapshotPayload,
});
export type SheetSnapshot = z.infer<typeof SheetSnapshot>;
