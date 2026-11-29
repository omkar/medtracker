"use client";

import { BLEND_CHILD_STATUS, type IngredientNode } from "@/lib/schemas";
import { formatAmount } from "@/lib/totals";

/**
 * One row in the hierarchical extraction review (docs/PLAN.md §5.2, §6). A blend
 * parent renders its declared total; its children render indented and always
 * show "amount not listed individually" — never an inferred amount (rule 1).
 * Per-row confidence and an editable provenance note are first-class here so the
 * uncertainty of a scanned label is visible and correctable (§5.5, §8).
 */

/** The label shown for a blend child's amount — we never infer it (rule 1, §6). */
export const BLEND_CHILD_AMOUNT_LABEL = "amount not listed individually";

function amountLabel(node: IngredientNode): string {
  if (node.quantity_status === BLEND_CHILD_STATUS) {
    return BLEND_CHILD_AMOUNT_LABEL;
  }
  if (node.amount.value !== null && node.amount.unit !== null) {
    return formatAmount(node.amount.value, node.amount.unit);
  }
  if (node.is_proprietary_blend) return "proprietary blend total";
  return "not declared";
}

export interface ProvenancePatch {
  source_text?: string | null;
  has_source_evidence?: boolean;
}

interface Props {
  node: IngredientNode;
  path: number[];
  onProvenanceChange: (path: number[], patch: ProvenancePatch) => void;
}

export function ExtractReviewNode({ node, path, onProvenanceChange }: Props) {
  const isChild = node.quantity_status === BLEND_CHILD_STATUS;
  const pct = Math.round(node.confidence * 100);
  const rowId = `ing-${path.join("-")}`;

  return (
    <li
      data-testid="ingredient-row"
      data-blend={node.is_proprietary_blend ? "true" : undefined}
      data-blend-child={isChild ? "true" : undefined}
      className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground">{node.name}</span>
          <span
            data-testid="ingredient-amount"
            className={
              isChild
                ? "text-xs italic text-muted-foreground"
                : "text-xs text-muted-foreground"
            }
          >
            {amountLabel(node)}
          </span>
        </div>
        <span
          data-testid="ingredient-confidence"
          data-confidence={node.confidence}
          className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
          title="Extraction confidence for this ingredient"
        >
          {pct}% sure
        </span>
      </div>

      {/* Editable provenance — the source text the extractor read (§8). */}
      <label className="flex flex-col gap-1 text-xs text-muted-foreground" htmlFor={rowId}>
        <span>Source on label</span>
        <input
          id={rowId}
          data-testid="ingredient-provenance"
          type="text"
          value={node.provenance.source_text ?? ""}
          placeholder="What the label says"
          onChange={(e) =>
            onProvenanceChange(path, { source_text: e.target.value })
          }
          className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </label>

      {node.children.length > 0 && (
        <ul className="ml-4 border-l border-border pl-3" data-testid="blend-children">
          {node.children.map((child, i) => (
            <ExtractReviewNode
              key={`${rowId}-${i}`}
              node={child}
              path={[...path, i]}
              onProvenanceChange={onProvenanceChange}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
