"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { LabelSource } from "@/components/labels/LabelSource";
import { RecordEditor, emptyRecord } from "@/components/record/RecordEditor";
import { quietAction } from "@/components/shell/styles";
import { parseSearch, releaseChoicesForSuggestion, titleCase, toConsumerBucket, withoutSearchStrength, type MedSuggestion, type ParsedSearch } from "@/lib/normalize";
import { doseIsAmount, formUnit } from "@/lib/forms";
import { matchIngredientName } from "@/lib/registry";
import type { LabelHit } from "@/lib/labels/dsld";
import type { LabelDraft } from "@/lib/labels/toProduct";
import { buildAddedProduct, saveAddedProduct, type AddedProduct } from "./addedProducts";
import { MedSearch } from "./MedSearch";


/**
 * Where a database prefill came from, what the % Daily Value check changed or
 * questioned, and a link to the database's own label image to compare with.
 */
function LabelSourceNotice({ draft }: { draft: LabelDraft }) {
  return <LabelSource id={draft.source.id} entryDate={draft.source.entryDate} name={draft.source.name}>
    {draft.notes.length > 0 && <ul className="flex flex-col gap-1" data-testid="label-notes">
      {draft.notes.map((note) => <li key={note.ingredient} data-testid="label-note" data-status={note.status} className="border-l-2 border-primary pl-3">{note.message}</li>)}
    </ul>}
  </LabelSource>;
}

function singleIngredient(name: string, matched: string | null): AddedProduct["product"]["ingredients"][number] {
  return {
    name,
    matched_registry_substance: matched,
    amount: { value: null, unit: null },
    quantity_status: "not_declared",
    label_section: "active",
    provenance: { method: "manual", source_text: null, has_source_evidence: false },
    confidence: 1,
    is_proprietary_blend: false,
    children: [],
  };
}

export function AddFlow() {
  const router = useRouter();
  const [record, setRecord] = useState<AddedProduct | null>(null);
  const [suggestion, setSuggestion] = useState<MedSuggestion | null>(null);
  const [search, setSearch] = useState<ParsedSearch | null>(null);
  const [labelDraft, setLabelDraft] = useState<LabelDraft | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);
  // A barcode the person scanned that no label carries: the label they then
  // pick by name opens its bottle check on photos, not on the barcode again.
  const [missedBarcode, setMissedBarcode] = useState<string | null>(null);
  /**
   * Open a database label. `barcode` is the number read off the bottle when
   * that is how the label was found; the server marks the draft as checked
   * against the bottle only when it is the label's own barcode.
   */
  const selectLabel = useCallback(async (hit: LabelHit, barcode: string | null) => {
    setLabelError(null);
    try {
      const res = await fetch(`/api/labels/${encodeURIComponent(hit.id)}${barcode ? `?barcode=${encodeURIComponent(barcode)}` : ""}`);
      const data = (await res.json()) as { draft?: LabelDraft; error?: string };
      if (!data.draft) throw new Error(data.error);
      setSearch(null);
      setSuggestion(null);
      setLabelDraft(data.draft);
      setRecord({ product: data.draft.product, regimen: data.draft.regimen });
      if (barcode) setMissedBarcode(null);
    } catch (e) {
      setLabelError(e instanceof Error && e.message ? e.message : "Couldn't open that label. Try again, or enter it by hand.");
    }
  }, []);
  const openLabel = useCallback((hit: LabelHit, barcode: string | null) => void selectLabel(hit, barcode), [selectLabel]);
  function select(picked: MedSuggestion, query: string) {
    setSearch(parseSearch(query));
    if (picked.source === "registry") return selectRegistry(picked);
    const next = withoutSearchStrength(picked);
    const draft = buildAddedProduct(next, toConsumerBucket(next), {dose_quantity: null, dose_unit: null, schedule: null, uncertain: false});
    const unit = formUnit(next.form);
    // A vial's dose is the amount drawn up, so it starts in mg; a pen or a pill is counted.
    draft.regimen.dose_unit = doseIsAmount(next.form) ? "mg" : unit;
    // A searched brand is what the person typed, so keep it with the generic.
    draft.product.brand = next.matched_alias ? titleCase(next.matched_alias) : null;
    // Search strength is parsed text, not catalog evidence of a per-unit basis.
    // Keep it as label text; the explicit strength question records the assertion.
    draft.product.strength = null;
    // A supplement from the catalog is its one ingredient; the amount and the
    // serving it refers to come from the person's label.
    if (next.kind === "supplement") {
      draft.product.serving = { quantity: null, unit };
      draft.product.ingredients = [singleIngredient(titleCase(next.generic), matchIngredientName(next.generic))];
    }
    setSuggestion(next);
    setRecord(draft);
  }
  /**
   * A known substance without catalog variants: prefill name, type and brand,
   * then ask form and release like manual entry. A supplement also records its
   * one ingredient, matched to the registry, with no amount until the person
   * enters it from the label.
   */
  function selectRegistry(next: MedSuggestion) {
    const draft = emptyRecord();
    draft.product.label_name = next.display_name;
    draft.product.kind = next.kind;
    draft.product.brand = next.matched_alias ? titleCase(next.matched_alias) : null;
    draft.product.consumer_medication_bucket = { ...draft.product.consumer_medication_bucket, display_name: next.display_name };
    if (next.kind === "supplement") {
      draft.product.ingredients = [singleIngredient(next.display_name, next.registry_name)];
    }
    setSuggestion(null);
    setRecord(draft);
  }
  return <section className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="add-flow">
    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Add a medication or supplement</h1>
    {record
      ? <button type="button" className={`${quietAction} -ml-3 self-start text-primary`} onClick={() => { setRecord(null); setSuggestion(null); setLabelDraft(null); setMissedBarcode(null); }}>
          <span aria-hidden>←</span> Back to search
        </button>
      : <MedSearch onSelect={(picked, query) => { setLabelDraft(null); select(picked, query); }} onSelectLabel={openLabel} onBarcodeMiss={setMissedBarcode} onManual={name => { const draft = emptyRecord(); draft.product.label_name = name || "New entry"; setSuggestion(null); setSearch(null); setLabelDraft(null); setRecord(draft); }} />}
    {!record && labelError && <p role="alert" className="text-sm text-destructive">{labelError}</p>}
    {record && labelDraft && <LabelSourceNotice draft={labelDraft} />}
    {record && <RecordEditor key={record.product.id} initial={record} creating onUseLabel={openLabel} missedBarcode={labelDraft ? missedBarcode : null} catalogSuggestion={suggestion} searchStrength={search?.strength ? {strength: search.strength, unitTyped: search.unitTyped} : null} catalogReleaseChoices={suggestion ? releaseChoicesForSuggestion(suggestion) : undefined} onCancel={() => router.push("/medications?cancelled=1")} onSave={value => {
      saveAddedProduct(value);
      router.push(`/medications?added=${encodeURIComponent(value.product.id)}`);
    }} />}
  </section>;
}
