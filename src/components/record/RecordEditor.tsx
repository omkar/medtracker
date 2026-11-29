"use client";

import { useEffect, useRef, useState } from "react";
import {
  Product,
  Regimen,
  type IngredientNode,
  AMOUNT_UNIT_VALUES,
  QUANTITY_STATUS_VALUES,
  RELEASE_BUCKET_VALUES,
  REGIMEN_TIMING_VALUES,
} from "@/lib/schemas";
import type { AddedProduct } from "@/components/add/addedProducts";
import { RELEASE_LABEL } from "@/components/list/format";
import { primaryAction, secondaryAction } from "@/components/shell/styles";

import { catalogSuggestionFor, resolveSuggestion, strengthChoices, toConsumerBucket, variantKey, type MedSuggestion, type ParsedStrength, type ReleaseChoice } from "@/lib/normalize";
import { productStrengthLabel, scheduleLabel } from "@/lib/dose";
import { doseIsAmount, formUnit, releaseApplies } from "@/lib/forms";
import { matchIngredientName } from "@/lib/registry";
import { combinesAcrossProducts, formatAmount, substanceDisplayName } from "@/lib/totals";
import { KIND_LABEL } from "@/components/list/format";
import { disclosure, DoseSummary, ServingFields, StrengthFields, UsageFields, unitLabel } from "./DoseFields";
import { hasProductIdentityChanged, isOwnStatement, prepareEntryProduct } from "./correction";
import { BottleCheck } from "@/components/labels/BottleCheck";
import { needsBottleCheck } from "@/lib/labels/bottle";
import type { LabelHit } from "@/lib/labels/dsld";

const control =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const action = secondaryAction;
const nullable = (value: string) => value.trim() || null;
/** A schedule as the confirm step words it: the button's words, or the person's own in quotes. */
const scheduleWords = (regimen: Pick<Regimen, "schedule" | "schedule_note">) =>
  regimen.schedule === "custom_note" && regimen.schedule_note ? `"${regimen.schedule_note}"` : scheduleLabel(regimen)?.toLowerCase() ?? "not recorded";
const sectionTitle = "text-base font-semibold text-foreground";
/** One-tap dose forms; the text field still takes anything else. */
const DOSE_FORMS = ["tablet", "capsule", "softgel", "gummy", "liquid", "powder", "drops", "patch", "pen", "injection", "inhaler", "cream"] as const;

type Issue = { path: PropertyKey[]; message: string };

/** The id of the name input of the ingredient an issue path points at. */
function ingredientPathId(path: PropertyKey[]): string {
  let id = "ingredients";
  for (let i = 1; i < path.length; i++) {
    if (typeof path[i] === "number") {
      id += `-${String(path[i])}`;
      if (path[i + 1] === "children") { id += "-member"; i++; }
    }
  }
  return `${id}-name`;
}

/** Validation issues as one plain sentence naming the field or ingredient. */
function describeIssues(issues: Issue[], product: Product): string {
  const lines = issues.map((issue) => {
    const [head] = issue.path;
    if (head === "ingredients") {
      let node: IngredientNode | undefined;
      let label = "";
      let list = product.ingredients;
      for (let i = 1; i < issue.path.length; i++) {
        const index = issue.path[i];
        if (typeof index !== "number") continue;
        node = list[index];
        label = label ? `${label}, member ${index + 1}` : `Ingredient ${index + 1}`;
        list = node?.children ?? [];
      }
      const name = node?.name.trim() ? ` (${node.name.trim()})` : "";
      const field = issue.path[issue.path.length - 1];
      const what = field === "value" ? "needs a positive amount, or none"
        : field === "name" ? "needs a name"
        : field === "children" ? "is marked as a blend but lists no members"
        : field === "quantity_status" ? "is a blend member, which cannot carry its own amount"
        : issue.message;
      return `${label}${name} ${what}.`;
    }
    if (head === "dose_quantity") return "The amount taken must be more than zero, or left blank.";
    if (head === "label_name") return "Enter the product name as it appears on the label.";
    if (head === "strength") return "The strength must be a positive amount with its unit.";
    if (head === "serving") return "The serving size must be more than zero, or left blank.";
    return `${String(head)}: ${issue.message}`;
  });
  return [...new Set(lines)].join(" ");
}

export function emptyRecord(): AddedProduct {
  const id = crypto.randomUUID();
  return {
    product: Product.parse({
      id,
      label_name: "New entry",
      kind: "supplement",
      source: "manual",
      facts_confirmed: true,
      consumer_medication_bucket: {
        display_name: "New entry",
        release_bucket: "unknown",
        user_needs_to_choose_release_profile: true,
        confidence: 1,
      },
    }),
    regimen: Regimen.parse({ product_id: id, confirmed: true }),
  };
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  error,
  inputRef,
}: {
  label: string;
  value: string | number | null;
  onChange: (value: string) => void;
  type?: string;
  error?: string | null;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const errorId = error ? `${label.replaceAll(" ", "-").toLowerCase()}-error` : undefined;
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span>{label}</span>
      <input
        ref={inputRef}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        className={`${control} ${error ? "border-destructive" : ""}`}
        type={type}
        step={type === "number" ? "any" : undefined}
        min={type === "number" ? "0" : undefined}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span id={errorId} className="text-destructive">{error}</span>}
    </label>
  );
}
function Choice({
  label,
  value,
  choices,
  onChange,
  blank = "Not recorded",
  labels,
}: {
  label: string;
  value: string | null;
  choices: readonly string[];
  onChange: (value: string) => void;
  /** Text for the empty option, or null to offer no empty option. */
  blank?: string | null;
  labels?: Record<string, string>;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span>{label}</span>
      <select
        aria-label={label}
        className={control}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {blank !== null && <option value="">{blank}</option>}
        {choices.map((v) => (
          <option key={v} value={v}>
            {labels?.[v] ?? (
              {
                rx: "Prescription medication",
                otc_drug: "OTC medication",
                supplement: "Vitamin / supplement",
              } as Record<string, string>
            )[v] ?? v.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    </label>
  );
}
function blankIngredient(child = false): IngredientNode {
  return {
    name: "",
    matched_registry_substance: null,
    amount: { value: null, unit: null },
    quantity_status: child
      ? "included_in_parent_total_not_declared"
      : "not_declared",
    label_section: "active",
    provenance: {
      method: "manual",
      source_text: null,
      has_source_evidence: false,
    },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}
/**
 * One line per ingredient: name, amount, unit. Typing a name matches it to the
 * registry by exact name or alias (never fuzzily); typing an amount records it
 * as declared on the label. Everything rarer sits behind "More".
 */
function Ingredients({
  nodes,
  onChange,
  product,
  child = false,
  path = "ingredients",
  advanced = false,
}: {
  nodes: IngredientNode[];
  onChange: (nodes: IngredientNode[]) => void;
  product: Pick<Product, "kind">;
  child?: boolean;
  path?: string;
  /** Show provenance and amount-status controls (extraction review, legacy records). */
  advanced?: boolean;
}) {
  const patch = (i: number, value: Partial<IngredientNode>) =>
    onChange(nodes.map((n, j) => (j === i ? { ...n, ...value } : n)));
  const amountOf = (node: IngredientNode, amount: IngredientNode["amount"]): Partial<IngredientNode> => {
    const declared = amount.value !== null && amount.unit !== null;
    const status = node.quantity_status;
    return {
      amount,
      quantity_status: child ? status
        : declared && status === "not_declared" ? "declared_exact"
        : !declared && status === "declared_exact" ? "not_declared" : status,
    };
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {nodes.map((node, i) => {
        const id = `${path}-${i}`;
        return (
        <div key={i} className="min-w-0 border-t border-border py-3 first:border-t-0 first:pt-0" data-testid={child ? "blend-member" : "ingredient"}>
          <div className={"grid min-w-0 gap-2 " + (child ? "grid-cols-[minmax(0,1fr)_2.75rem]" : "grid-cols-[minmax(0,1fr)_7rem_2.75rem] sm:grid-cols-[minmax(0,1fr)_6rem_7rem_2.75rem]")}>
            <input
              id={`${id}-name`}
              aria-label={child ? `Blend member ${i + 1} name` : `Ingredient ${i + 1} name`}
              placeholder={child ? "Blend member" : "Ingredient name as printed"}
              className={`${control} ${child ? "" : "col-span-2 sm:col-span-1"}`}
              value={node.name}
              onChange={(e) =>
                patch(i, { name: e.target.value, matched_registry_substance: matchIngredientName(e.target.value), confidence: 1 })
              }
            />
            {!child && (
              <>
                <input
                  aria-label={`Ingredient ${i + 1} amount`}
                  className={`${control} col-start-1 sm:col-start-auto`}
                  type="number" min="0" step="any" inputMode="decimal" placeholder="Amount"
                  value={node.amount.value ?? ""}
                  // A new figure no longer matches the label's restated form.
                  onChange={(e) => patch(i, { ...amountOf(node, { ...node.amount, value: e.target.value === "" ? null : Number(e.target.value) }), amount_form: null })}
                />
                <select
                  aria-label={`Ingredient ${i + 1} unit`}
                  className={control}
                  value={node.amount.unit ?? ""}
                  // "mcg DFE" is a basis on a mass unit; another unit drops it.
                  onChange={(e) => patch(i, { ...amountOf(node, { ...node.amount, unit: (e.target.value || null) as IngredientNode["amount"]["unit"] }), amount_basis: null, amount_form: null })}
                >
                  <option value="">Unit</option>
                  {AMOUNT_UNIT_VALUES.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
                </select>
              </>
            )}
            <button
              type="button"
              aria-label={`Remove ${child ? "blend member" : "ingredient"} ${i + 1}`}
              className={`${action} row-start-1 min-w-0 px-0 ${child ? "col-start-2" : "col-start-3 sm:col-start-auto"}`}
              onClick={() => onChange(nodes.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
          {!child && node.amount.value !== null && node.amount.unit !== null && (node.amount_basis || node.amount_form) && (
            <p className="mt-1.5 text-xs text-muted-foreground" data-testid="amount-basis">
              {`On the label: ${formatAmount(node.amount.value, node.amount.unit, node.amount_basis)}`}
              {node.amount_form?.amount.value != null && node.amount_form.amount.unit !== null
                ? ` (${formatAmount(node.amount_form.amount.value, node.amount_form.amount.unit)} ${node.amount_form.name})`
                : ""}
            </p>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">
            {node.is_proprietary_blend
              ? "Blend: members have no amounts of their own."
              : child
                ? "No amount of its own."
                : node.matched_registry_substance
                  ? combinesAcrossProducts(node.matched_registry_substance, node.label_section)
                    ? `Matched: ${substanceDisplayName(node.matched_registry_substance)}`
                    : `Matched: ${substanceDisplayName(node.matched_registry_substance)} (inactive)`
                  : node.name.trim()
                    ? "Not matched: kept as written, never added up."
                    : ""}
          </p>
          {(advanced || !child) && <details className="mt-1">
            <summary className={disclosure}>More</summary>
            <div className="grid min-w-0 gap-3 py-2 sm:grid-cols-2">
              {advanced && <Choice
                label="Label section"
                value={node.label_section}
                choices={["active", "other"]}
                labels={{ active: "Active ingredients / Supplement Facts", other: "Other ingredients" }}
                onChange={(v) => patch(i, { label_section: v as IngredientNode["label_section"] })}
              />}
              {advanced && !child && !node.is_proprietary_blend && (
                <Choice
                  label="How the amount is stated"
                  value={node.quantity_status}
                  choices={QUANTITY_STATUS_VALUES.filter((v) => v !== "included_in_parent_total_not_declared" && v !== "proprietary_blend_total")}
                  onChange={(v) => patch(i, { quantity_status: v as IngredientNode["quantity_status"] })}
                />
              )}
              {advanced && <Field
                label="Source text"
                value={node.provenance.source_text}
                onChange={(v) =>
                  patch(i, { provenance: { method: "manual", source_text: nullable(v), has_source_evidence: !!v.trim() } })
                }
              />}
              {advanced && <Field
                label="Registry match (blank if unverified)"
                value={node.matched_registry_substance}
                onChange={(v) => patch(i, { matched_registry_substance: nullable(v) })}
              />}
              {!child && (
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" className="size-5" checked={node.is_proprietary_blend}
                    onChange={(e) => patch(i, e.target.checked
                      ? { is_proprietary_blend: true, quantity_status: "proprietary_blend_total", children: node.children }
                      : { is_proprietary_blend: false, quantity_status: node.amount.value !== null && node.amount.unit !== null ? "declared_exact" : "not_declared", children: [] })} />
                  This is a proprietary blend (lists members without amounts)
                </label>
              )}
            </div>
          </details>}
          {node.is_proprietary_blend && (
            <div className="mt-2 border-l-2 border-border pl-3">
              <Ingredients
                nodes={node.children}
                product={product}
                child
                path={`${id}-member`}
                advanced={advanced}
                onChange={(children) => patch(i, { children })}
              />
            </div>
          )}
        </div>
      );})}
      <button
        type="button"
        className={`${action} self-start`}
        onClick={() => onChange([...nodes, blankIngredient(child)])}
      >
        Add {child ? "blend member" : "ingredient"}
      </button>
    </div>
  );
}

/**
 * The label amount for a single-ingredient supplement picked from search
 * ("Vitamin D3 · 2,000 IU"). It edits the one recorded ingredient, so the
 * substance reaches the sheet's ingredient sections. Blank stays not declared.
 */
function SupplementAmount({
  product,
  onChange,
  searchStrength,
}: {
  product: Product;
  onChange: (patch: Partial<Product>) => void;
  searchStrength?: { strength: ParsedStrength; unitTyped: boolean } | null;
}) {
  const node = product.ingredients[0];
  if (product.kind !== "supplement" || product.ingredients.length !== 1 || !node || node.is_proprietary_blend) return null;
  const set = (amount: IngredientNode["amount"]) =>
    onChange({
      ingredients: [{
        ...node,
        amount,
        quantity_status: amount.value !== null && amount.unit !== null ? "declared_exact" : "not_declared",
      }],
    });
  const suggestion = searchStrength?.unitTyped ? searchStrength.strength : null;
  const label = `${node.name || "Ingredient"} per serving`;
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 sm:max-w-sm">
        <input
          aria-label={label}
          className={control}
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          placeholder="Not sure"
          value={node.amount.value ?? ""}
          onChange={(e) => set({ ...node.amount, value: e.target.value === "" ? null : Number(e.target.value) })}
        />
        <select
          aria-label={`${label} unit`}
          className={control}
          value={node.amount.unit ?? ""}
          onChange={(e) => set({ ...node.amount, unit: (e.target.value || null) as IngredientNode["amount"]["unit"] })}
        >
          <option value="">Unit</option>
          {AMOUNT_UNIT_VALUES.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
        </select>
      </div>
      {suggestion && node.amount.value === null && (
        <button type="button" className="min-h-11 self-start text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => set({ value: suggestion.value, unit: suggestion.unit })}>
          Use {suggestion.value.toLocaleString("en-US")} {suggestion.unit} from your search
        </button>
      )}
    </div>
  );
}

export function RecordEditor({
  initial,
  creating = false,
  onSave,
  onCancel,
  catalogReleaseChoices,
  catalogSuggestion,
  sourceEvidence,
  searchStrength,
  onUseLabel,
  missedBarcode,
}: {
  /** Start over from another database label that carries the scanned barcode (adding only). */
  onUseLabel?: (hit: LabelHit, barcode: string) => void;
  /** A barcode the person scanned that no database label carries, so the bottle check opens on photos. */
  missedBarcode?: string | null;
  /** Strength typed in the search, offered as a one-tap fill (never applied silently). */
  searchStrength?: { strength: ParsedStrength; unitTyped: boolean } | null;
  catalogSuggestion?: MedSuggestion | null;
  catalogReleaseChoices?: readonly ReleaseChoice[];
  sourceEvidence?: (product: Product, onChange: (patch: Partial<Product>) => void) => React.ReactNode;
  initial: AddedProduct;
  creating?: boolean;
  onSave: (record: AddedProduct) => void;
  onCancel: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  // An existing catalog pick keeps its one-tap strengths when edited.
  const [suggestion] = useState(() => catalogSuggestion ?? (creating ? null : catalogSuggestionFor(initial.product)));
  const [product, setProduct] = useState(() => {
    const product = {
      ...initial.product,
      label_name:
        initial.product.label_name === "New entry"
          ? ""
          : initial.product.label_name,
    };
    // "minoxidil 2.5" picked as the 2.5 mg tablet: the typed number is a
    // strength this product is sold in, so it is already tapped.
    const typed = searchStrength?.strength;
    if (creating && suggestion && typed && product.kind !== "supplement" && !product.strength) {
      const same = strengthChoices(suggestion.generic, product.consumer_medication_bucket.release_bucket, undefined, product.form)
        .filter((c) => c.value === typed.value && (searchStrength?.unitTyped ? c.unit === typed.unit : true));
      const choice = same.length === 1 ? same[0] : same.find((c) => c.unit === typed.unit);
      if (choice) {
        product.form = choice.form;
        product.strength = { amount: { value: choice.value, unit: choice.unit }, per_quantity: choice.per_quantity, per_unit: choice.per_unit, confirmed: true };
      }
    }
    return product;
  });
  const [kindChosen, setKindChosen] = useState(
    !creating || initial.product.source === "extraction" || initial.product.source === "label_database" || initial.product.consumer_medication_bucket.display_name !== "New entry",
  );
  const [regimen, setRegimen] = useState(initial.regimen);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<AddedProduct | null>(null);
  /**
   * The facts an edit is compared with. It starts as the saved record and
   * moves when the person settles the label against photos of their bottle:
   * those lines were each put beside their own photo and accepted, so saving
   * them is not a second correction to confirm.
   */
  const [baseline, setBaseline] = useState(initial.product);
  /**
   * Facts that arrived unconfirmed (a label photo, a legacy record) are
   * confirmed by saving, and the editor says so above Save. A label-database
   * pick is saved as the person's record too, but whether it matches their
   * bottle is a separate question answered by the bottle check, never by Save.
   */
  const factsToConfirm = !initial.product.facts_confirmed;
  const [reviewRegimen, setReviewRegimen] = useState(initial.regimen.confirmed);
  // A catalog or label-database pick already knows what it is: its identity
  // starts folded into one line, like a search result.
  const labelPick = creating && initial.product.source === "label_database";
  const identitySummary = !!suggestion || labelPick;
  const [identityOpen, setIdentityOpen] = useState(suggestion ? suggestion.is_unknown_option : !labelPick);
  /** A record the person made themselves saves like a fresh entry: no correction review. */
  const ownStatement = creating || isOwnStatement(initial.product);
  const p = (patch: Partial<Product>) => {
    setProduct((prev) => ({ ...prev, ...patch }));
    setPending(null);
  };
  function preparedProduct(draft: Product) {
    return prepareEntryProduct(baseline, draft, creating);
  }
  /** The bottle check's result: its mark, and any facts the photos changed. */
  function applyBottleCheck(patch: Partial<Product>) {
    const next = { ...product, ...patch };
    setProduct(next);
    setPending(null);
    // Lines the person settled beside their own photo are not asked about again on save;
    // taking the check back returns to what was saved.
    if (patch.bottle_check?.method === "photo") setBaseline({ ...next, label_name: next.label_name.trim(), facts_confirmed: true });
    else if (patch.bottle_check === null) setBaseline(initial.product);
    // The dose is counted in the label's serving unit; follow it when the bottle names another.
    const unit = next.serving?.unit ?? null;
    if (unit && unit !== product.serving?.unit && regimen.dose_unit === (product.serving?.unit ?? null)) {
      setRegimen((prev) => ({ ...prev, dose_unit: unit }));
    }
  }
  const previewProduct = preparedProduct({ ...product, facts_confirmed: true });
  const r = (patch: Partial<Regimen>) => {
    setRegimen((prev) => ({ ...prev, ...patch }));
    setPending(null);
  };
  function save(record: AddedProduct) {
    try {
      onSave(record);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not save. Your changes remain here.",
      );
      setPending(null);
    }
  }
  function submit() {
    setError(null);
    setNameError(null);
    if (!product.label_name.trim()) {
      setIdentityOpen(true);
      setNameError("Enter the product name as it appears on the label.");
      setError("Add a product name before saving.");
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    if (!kindChosen) {
      setError("Choose prescription, OTC medication, or vitamin / supplement.");
      return;
    }
    if (product.strength && product.strength.amount.value !== null && product.strength.amount.unit === null) {
      setError("Choose the unit for the strength (mg, mcg, …) so it can be recorded.");
      requestAnimationFrame(() => document.querySelector<HTMLSelectElement>('select[aria-label="Strength unit"]')?.focus());
      return;
    }
    // A blend member row left blank is nothing to save, not an error.
    const withoutBlankMembers = (nodes: IngredientNode[]): IngredientNode[] =>
      nodes.map((node) => ({ ...node, children: withoutBlankMembers(node.children.filter((member) => member.name.trim() || member.amount.value !== null)) }));
    const parsedProduct = Product.safeParse({
      ...product,
      ingredients: withoutBlankMembers(product.ingredients),
      label_name: product.label_name.trim(),
      facts_confirmed: true,
      consumer_medication_bucket: {
        ...product.consumer_medication_bucket,
        display_name: product.label_name.trim(),
      },
    });
    const parsedRegimen = Regimen.safeParse({
      ...regimen,
      confirmed: reviewRegimen,
    });
    if (!parsedProduct.success || !parsedRegimen.success) {
      const issues = [...(parsedProduct.success ? [] : parsedProduct.error.issues), ...(parsedRegimen.success ? [] : parsedRegimen.error.issues)];
      setError(describeIssues(issues, product));
      const ingredientIssue = issues.find((issue) => issue.path[0] === "ingredients");
      if (ingredientIssue) {
        const id = ingredientPathId(ingredientIssue.path);
        requestAnimationFrame(() => document.getElementById(id)?.focus());
      }
      return;
    }
    const record = {
      product: preparedProduct(parsedProduct.data),
      regimen: parsedRegimen.data,
    };
    const identityChanged = hasProductIdentityChanged(baseline, parsedProduct.data);
    const scheduled = (v: Regimen) =>
      v.schedule !== null &&
      !["as_needed", "custom_note"].includes(v.schedule) &&
      !v.prn;
    const scheduleChanged =
      scheduled(initial.regimen) !== scheduled(regimen) &&
      (initial.regimen.schedule !== null || initial.regimen.prn === true);
    const doseChanged =
      regimen.dose_quantity !== initial.regimen.dose_quantity ||
      regimen.dose_unit !== initial.regimen.dose_unit ||
      regimen.schedule !== initial.regimen.schedule;
    if (!ownStatement && (identityChanged || scheduleChanged || doseChanged))
      setPending(record);
    else save(record);
  }
  // A catalog pick that still needs the person to say which one ("Not sure
  // which one"): the choice leads section 1 as chips, and moves under
  // "Edit name, type or form" once answered.
  const releaseUnresolved = product.consumer_medication_bucket.release_bucket === "unknown";
  const catalogChoiceValue = releaseUnresolved ? "unknown" : variantKey({ release_bucket: product.consumer_medication_bucket.release_bucket, form: product.form ?? "" });
  const catalogChoice = catalogSuggestion && catalogReleaseChoices && releaseApplies(product)
    ? <div className="flex min-w-0 flex-col gap-2 text-sm font-medium sm:col-span-2" role="group" aria-label="Which do you have?">
        <span>Which do you have?</span>
        <div className="flex flex-wrap gap-1.5">
          {catalogReleaseChoices.map((choice) => <button key={choice.key} type="button" aria-pressed={catalogChoiceValue === choice.key}
            className={"min-h-11 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
              (catalogChoiceValue === choice.key ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-hover")}
            onClick={() => {
              const key = choice.key === "unknown" ? "unknown" : choice.key;
              const resolved = resolveSuggestion(catalogSuggestion, key);
              // "Not sure" keeps the name the pick opened with, never the row's own label.
              p({ label_name: key === "unknown" ? initial.product.label_name : resolved.display_name, form: resolved.form, consumer_medication_bucket: toConsumerBucket(resolved, key), strength: null, strength_text: resolved.strength ? `${resolved.strength.value} ${resolved.strength.unit}` : null });
            }}>{choice.label}</button>)}
        </div>
      </div>
    : null;
  // A dose drawn from a vial is the amount of drug ("3.75 mg"), so it is asked
  // first; the label concentration is optional detail after it.
  const doseFirst = product.kind !== "supplement" && doseIsAmount(product.form);
  const usageSection = (
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className={`mb-3 ${sectionTitle}`}>How you take it</legend>
        {!initial.regimen.confirmed && (
          <label className="flex items-start gap-3 text-sm sm:col-span-2">
            <input
              className="mt-1 size-5"
              type="checkbox"
              checked={reviewRegimen}
              onChange={(e) => {
                setReviewRegimen(e.target.checked);
                setPending(null);
              }}
            />
            I checked these legacy directions. Until reviewed they are excluded
            from daily totals.
          </label>
        )}
        <UsageFields product={product} regimen={regimen} onChange={r} />
        {(regimen.dose_quantity !== null || regimen.schedule !== null) && <DoseSummary product={previewProduct} regimen={{...regimen, confirmed: reviewRegimen}} />}
        <details>
          <summary className={disclosure}>Directions and optional details</summary>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Choice
          label="Timing"
          value={regimen.timing}
          choices={REGIMEN_TIMING_VALUES}
          onChange={(v) => r({ timing: (v || null) as Regimen["timing"] })}
        />
        <Choice
          label="As-needed use"
          value={regimen.prn === null ? null : regimen.prn ? "yes" : "no"}
          choices={["yes", "no"]}
          onChange={(v) =>
            r({
              prn: !v ? null : v === "yes",
              schedule:
                v === "yes"
                  ? "as_needed"
                  : regimen.schedule === "as_needed"
                    ? null
                    : regimen.schedule,
            })
          }
        />
        <Field
          label="Start date"
          type="date"
          value={regimen.start_date}
          onChange={(v) => r({ start_date: nullable(v) })}
        />
        <Field
          label="Prescriber"
          value={regimen.prescriber}
          onChange={(v) => r({ prescriber: nullable(v) })}
        />
        <Field
          label="Prescribed directions"
          value={regimen.prescribed_directions}
          onChange={(v) => r({ prescribed_directions: nullable(v) })}
        />
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          Actual use / notes
          <textarea
            aria-label="Actual use / notes"
            className={control}
            rows={3}
            value={regimen.notes ?? ""}
            onChange={(e) => r({ notes: nullable(e.target.value) })}
          />
        </label>
          </div>
        </details>
      </fieldset>
  );
  return (
    <form
      className="flex min-w-0 flex-col gap-8 [&_:is(input,select,textarea,button,summary)]:scroll-mb-24"
      aria-label={
        creating
          ? "New medication or supplement"
          : "Edit medication or supplement"
      }
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={creating ? "sr-only" : undefined}>
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {creating ? "Product details" : "Edit details"}
        </h2>
      </div>
      {product.source === "label_database" && product.label_reference && (
        <BottleCheck product={product} onChange={applyBottleCheck} onUseLabel={onUseLabel} missedBarcode={missedBarcode} />
      )}
      {identitySummary && <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1" data-testid="identity-summary">
        <div className="min-w-0"><p className="text-lg font-semibold">{product.label_name}</p><p className="mt-0.5 text-sm text-muted-foreground">{[KIND_LABEL[product.kind], product.brand && !product.label_name.includes(product.brand) ? product.brand : null, product.form ?? "Form not recorded", releaseApplies(product) ? RELEASE_LABEL[product.consumer_medication_bucket.release_bucket]?.toLowerCase() ?? product.consumer_medication_bucket.release_bucket : null].filter(Boolean).join(" · ")}</p></div>
        <button type="button" className={`${disclosure} -mx-2 px-2`} aria-expanded={identityOpen} onClick={() => setIdentityOpen(!identityOpen)}>{identityOpen ? "Hide details" : "Edit name, type or form"}</button>
      </div>}
      <details className={identitySummary && !identityOpen ? "-mt-8" : undefined} open={identityOpen} onToggle={e => setIdentityOpen(e.currentTarget.open)}>
      <summary className="sr-only">Product identity</summary>
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className={`mb-3 ${sectionTitle}`}>What it is</legend>
        <Field
          label="Product name"
          value={product.label_name}
          inputRef={nameRef}
          error={nameError}
          onChange={(label_name) => { setNameError(null); p({ label_name }); }}
        />
        <Choice
          label="Product type"
          blank="Choose one"
          value={kindChosen ? product.kind : null}
          choices={["rx", "otc_drug", "supplement"]}
          onChange={(v) => {
            setKindChosen(!!v);
            if (v) p({ kind: v as Product["kind"] });
          }}
        />
        <div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
          <Field
            label="Dose form"
            value={product.form}
            onChange={(v) => p({ form: nullable(v) })}
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common dose forms">
            {DOSE_FORMS.map((form) => (
              <button
                key={form}
                type="button"
                aria-pressed={product.form === form}
                onClick={() => p({ form })}
                className={
                  "min-h-9 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                  (product.form === form
                    ? "border-primary bg-accent text-foreground"
                    : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground")
                }
              >
                {form}
              </button>
            ))}
          </div>
        </div>
        {catalogChoice && !releaseUnresolved ? catalogChoice
        : catalogChoice ? null
        : releaseApplies(product) ? <Choice
          label="Release profile"
          blank={null}
          labels={RELEASE_LABEL}
          value={product.consumer_medication_bucket.release_bucket}
          choices={RELEASE_BUCKET_VALUES}
          onChange={(v) => {
            p({
              consumer_medication_bucket: {
                ...product.consumer_medication_bucket,
                release_bucket: (v ||
                  "unknown") as Product["consumer_medication_bucket"]["release_bucket"],
                user_needs_to_choose_release_profile: !v || v === "unknown",
                hint: null,
              },
            });
          }}
        /> : null}
        <Field
          label="Brand"
          value={product.brand}
          onChange={(v) => p({ brand: nullable(v) })}
        />
      </fieldset>
      </details>
      {doseFirst && usageSection}
      <section className="flex min-w-0 flex-col gap-3" aria-label="What the label says">
        <h3 className={sectionTitle} aria-hidden>What the label says</h3>
        {catalogChoice && releaseUnresolved && catalogChoice}
        {product.kind === "supplement" && product.form?.includes(" or ") && <div className="flex min-w-0 flex-col gap-2 text-sm font-medium" role="group" aria-label="Which form do you have?">
          <span>Which do you have?</span>
          <div className="flex flex-wrap gap-1.5">
            {product.form.split(" or ").map((form) => <button key={form} type="button"
              className="min-h-11 rounded-full border border-border-strong px-4 text-sm hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                const from = product.form!;
                const unit = formUnit(form);
                p({ form, label_name: product.label_name.replace(from, form),
                  consumer_medication_bucket: { ...product.consumer_medication_bucket, display_name: product.consumer_medication_bucket.display_name.replace(from, form) },
                  serving: { quantity: product.serving?.quantity ?? null, unit: product.serving?.unit ?? unit } });
                if (regimen.dose_unit === null) r({ dose_unit: unit });
              }}>{form}</button>)}
          </div>
        </div>}
        {product.kind === "supplement" && <ServingFields product={product} onChange={p} />}
        <SupplementAmount product={product} onChange={p} searchStrength={searchStrength} />
        <StrengthFields product={product} onChange={p} suggested={searchStrength?.strength ?? null} compact={!creating}
          choices={suggestion && product.kind !== "supplement" ? strengthChoices(suggestion.generic, product.consumer_medication_bucket.release_bucket, undefined, product.form) : []} />
      </section>
      {sourceEvidence?.(product, p)}
      {!doseFirst && usageSection}
      {(product.kind !== "rx" || product.ingredients.length > 0 || !ownStatement) && <details>
        <summary className={disclosure}>Ingredients ({product.ingredients.length})</summary>
        <p className="mb-3 text-sm text-muted-foreground">Amounts per label serving.</p>
        <Ingredients
          nodes={product.ingredients}
          product={product}
          advanced={!ownStatement}
          onChange={(ingredients) => p({ ingredients })}
        />
      </details>}
      {product.clinical_substance && (
        <details>
          <summary className={disclosure}>Structured clinical substance</summary>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Clinical ingredient"
              value={product.clinical_substance.ingredient}
              onChange={(ingredient) =>
                p({
                  clinical_substance: {
                    ...product.clinical_substance!,
                    ingredient,
                  },
                })
              }
            />
            <Field
              label="Precise ingredient"
              value={product.clinical_substance.precise_ingredient}
              onChange={(v) =>
                p({
                  clinical_substance: {
                    ...product.clinical_substance!,
                    precise_ingredient: nullable(v),
                  },
                })
              }
            />
            <Field
              label="Clinical strength amount"
              type="number"
              value={product.clinical_substance.strength.amount.value}
              onChange={(v) =>
                p({
                  clinical_substance: {
                    ...product.clinical_substance!,
                    strength: {
                      ...product.clinical_substance!.strength,
                      amount: {
                        ...product.clinical_substance!.strength.amount,
                        value: v ? Number(v) : null,
                      },
                    },
                  },
                })
              }
            />
            <Choice
              label="Clinical strength unit"
              value={product.clinical_substance.strength.amount.unit}
              choices={AMOUNT_UNIT_VALUES}
              onChange={(v) =>
                p({
                  clinical_substance: {
                    ...product.clinical_substance!,
                    strength: {
                      ...product.clinical_substance!.strength,
                      amount: {
                        ...product.clinical_substance!.strength.amount,
                        unit: (v || null) as IngredientNode["amount"]["unit"],
                      },
                    },
                  },
                })
              }
            />
            <Field
              label="Strength basis"
              value={product.clinical_substance.strength.basis}
              onChange={(v) =>
                p({
                  clinical_substance: {
                    ...product.clinical_substance!,
                    strength: {
                      ...product.clinical_substance!.strength,
                      basis: nullable(v),
                    },
                  },
                })
              }
            />
          </div>
          <button
            type="button"
            className={`${action} mt-3`}
            onClick={() => p({ clinical_substance: null })}
          >
            Clear clinical substance
          </button>
        </details>
      )}
      {product.exact_drug_product_candidate && (
        <details>
          <summary className={disclosure}>Exact product information</summary>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                "rxnorm_cui",
                "rxnorm_candidate",
                "ndc",
                "brand",
                "release_specifics",
                "source",
              ] as const
            ).map((key) => (
              <Field
                key={key}
                label={key.replaceAll("_", " ")}
                value={product.exact_drug_product_candidate![key]}
                onChange={(v) =>
                  p({
                    exact_drug_product_candidate: {
                      ...product.exact_drug_product_candidate!,
                      [key]: nullable(v),
                    },
                  })
                }
              />
            ))}
            <Choice
              label="Normalization status"
              value={product.exact_drug_product_candidate.normalization_status}
              choices={["unnormalized", "candidate", "confirmed"]}
              onChange={(v) =>
                p({
                  exact_drug_product_candidate: {
                    ...product.exact_drug_product_candidate!,
                    normalization_status: v as
                      | "unnormalized"
                      | "candidate"
                      | "confirmed",
                  },
                })
              }
            />
          </div>
          <button
            type="button"
            className={`${action} mt-3`}
            onClick={() => p({ exact_drug_product_candidate: null })}
          >
            Clear exact product
          </button>
        </details>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {pending ? (
        <section
          role="alertdialog"
          aria-label="Confirm clinical changes"
          aria-describedby="clinical-confirm-description"
          className="rounded-md bg-surface-hover p-4"
        >
          <h3 className="font-semibold">Confirm clinical changes</h3>
          <p id="clinical-confirm-description" className="my-2 text-sm">
            You changed identity, strength, ingredients, release, dose or
            schedule. Check these changes against the label or your directions
            before saving.
          </p>
          {!pending.product.facts_confirmed && (
            <p className="mb-3 text-sm">
              These changes save with the facts not confirmed, and they stay
              out of daily totals. Open it again once you have checked the name,
              strength, form and ingredient amounts against the label, and save.
            </p>
          )}
          <p className="mb-3 break-words text-sm">
            {initial.product.label_name} → {pending.product.label_name};
            strength {productStrengthLabel(initial.product) ?? "not recorded"} →{" "}
            {productStrengthLabel(pending.product) ?? "not recorded"}; form{" "}
            {initial.product.form ?? "not recorded"} → {pending.product.form ?? "not recorded"}; release{" "}
            {initial.product.consumer_medication_bucket.release_bucket.replaceAll("_", " ")} →{" "}
            {pending.product.consumer_medication_bucket.release_bucket.replaceAll("_", " ")}; schedule{" "}
            {scheduleWords(initial.regimen)} →{" "}
            {scheduleWords(pending.regimen)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              autoFocus
              type="button"
              className={action}
              onClick={() => setPending(null)}
            >
              Keep editing
            </button>
            <button
              type="button"
              className={primaryAction}
              onClick={() => save(pending)}
            >
              Confirm changes
            </button>
          </div>
        </section>
      ) : (
        <div className="sticky bottom-0 z-10 -mx-4 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:p-0">
          {/* A database label is checked against the bottle above, never by saving. */}
          {needsBottleCheck(product)
            ? <p className="w-full text-sm text-muted-foreground" data-testid="bottle-unchecked-save">Not checked against your bottle yet. You can save now; your list and summary will say so until you check it.</p>
            : factsToConfirm && !product.label_reference && <p className="w-full text-sm text-muted-foreground" data-testid="save-confirms">Saving confirms the name, strength and amounts match your label.</p>}
          <button
            type="submit"
            className={primaryAction}
          >
            {creating ? "Save to my list" : "Save changes"}
          </button>
          <button type="button" className={action} onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </form>
  );
}
