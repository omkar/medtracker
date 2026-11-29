import { z } from "zod";
import { LabelSection, QuantityStatus } from "./enums";
import { Amount, Confidence, Provenance } from "./common";

/**
 * The nutrient-equivalent basis a label states an amount on: "667 mcg DFE"
 * (dietary folate equivalents), "mcg RAE", "mg NE", "mg alpha-TE". The number
 * stays in its mass unit; the basis travels with it so the sheet never prints
 * an equivalent figure as a plain weight.
 */
export const AMOUNT_BASIS_VALUES = ["DFE", "RAE", "NE", "alpha-TE"] as const;
export const AmountBasis = z.enum(AMOUNT_BASIS_VALUES);
export type AmountBasis = z.infer<typeof AmountBasis>;

/**
 * The same nutrient restated as the specific form the label names, with its
 * own weight: "Folate 667 mcg DFE (400 mcg L-5-MTHF)". It describes the same
 * amount, never a second one, so it is shown beside the amount and never added.
 */
export const AmountForm = z.object({
  name: z.string().trim().min(1),
  amount: Amount,
});
export type AmountForm = z.infer<typeof AmountForm>;

/**
 * Per-product ingredient tree (§6 `ingredient_node`).
 *
 * A node is either a leaf ingredient or a proprietary-blend parent whose
 * `children` are the blend members. The proprietary-blend invariants
 * (§6 validation rules 1–2) are enforced here as schema-level refinements so
 * the rule "never infer a blend child's amount" holds everywhere the schema is
 * used — client and server, manual entry and extraction.
 */

export const BLEND_CHILD_STATUS = "included_in_parent_total_not_declared" as const;

// Base node fields, shared by leaves and blend parents. Children are attached
// via z.lazy in the recursive schema below.
const ingredientNodeBase = z.object({
  name: z.string().min(1),
  /** Registry normalized name, or null when unmatched/unverified (§6). */
  matched_registry_substance: z.string().min(1).nullable(),
  amount: Amount,
  /** Equivalent basis of `amount` ("DFE"), when the label states one. */
  amount_basis: AmountBasis.nullable().optional(),
  /** The same amount restated as a named form ("400 mcg L-5-MTHF"). */
  amount_form: AmountForm.nullable().optional(),
  quantity_status: QuantityStatus,
  label_section: LabelSection,
  provenance: Provenance,
  confidence: Confidence,
  /** True when this node is a proprietary blend whose children are folded. */
  is_proprietary_blend: z.boolean(),
});

export type IngredientNode = z.infer<typeof ingredientNodeBase> & {
  children: IngredientNode[];
};

/**
 * The recursive node schema. `superRefine` runs the invariants that need the
 * whole node (self + children) in scope. `children` is required (use `[]` for a
 * leaf) so the recursive input and output types stay identical — a Zod-recursion
 * requirement when the schema carries a self-referential type annotation.
 */
export const IngredientNode: z.ZodType<IngredientNode> = ingredientNodeBase
  .extend({
    children: z.lazy(() => IngredientNode.array()),
  })
  .superRefine((node, ctx) => {
    // Structural: only proprietary blends may carry children. A plain leaf with
    // children is a modeling error.
    if (!node.is_proprietary_blend && node.children.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["children"],
        message:
          "Only a proprietary-blend node may have children; a non-blend ingredient must be a leaf.",
      });
    }

    // A blend parent declares a total, not a null; its children never do.
    if (node.is_proprietary_blend && node.children.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["children"],
        message: "A proprietary-blend node must list its blend members as children.",
      });
    }

    // Global cross-check: this status means "folded into a parent total", so the
    // amount must be null wherever it appears.
    if (
      node.quantity_status === BLEND_CHILD_STATUS &&
      node.amount.value !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount", "value"],
        message: `An ingredient marked ${BLEND_CHILD_STATUS} must have a null amount.`,
      });
    }

    // Validate each direct child of a blend parent against the blend invariants.
    if (node.is_proprietary_blend) {
      node.children.forEach((child, index) => {
        // Rule 1: a blend child with a non-null amount and NO explicit source
        // evidence is rejected — this is the "never infer a child amount" guard.
        if (child.amount.value !== null && !child.provenance.has_source_evidence) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["children", index, "amount", "value"],
            message:
              "Proprietary-blend child amount cannot be inferred: a non-null amount requires explicit source evidence (validation rule 1, §6).",
          });
        }

        // Rule 2: blend children are `included_in_parent_total_not_declared`
        // with null amounts.
        if (child.quantity_status !== BLEND_CHILD_STATUS) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["children", index, "quantity_status"],
            message: `A proprietary-blend child must be ${BLEND_CHILD_STATUS} (validation rule 2, §6).`,
          });
        }
        if (child.amount.value !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["children", index, "amount", "value"],
            message:
              "A proprietary-blend child must have a null amount (validation rule 2, §6).",
          });
        }
      });
    }
  });
