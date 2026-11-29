"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RecordEditor } from "@/components/record/RecordEditor";
import type { AddedProduct } from "@/components/add/addedProducts";
import { useState } from "react";
import type {
  ExtractionValidationFlag,
  IngredientNode,
  LabelExtraction,
} from "@/lib/schemas";
import { extractionToAddedProduct } from "@/lib/extraction/toProduct";
import { saveAddedProduct } from "@/components/add/addedProducts";
import { preparePhoto } from "@/components/labels/photo";
import { ExtractReviewNode, type ProvenancePatch } from "./ExtractReviewNode";

/**
 * Extraction review flow (docs/PLAN.md §5.2 → §5.4). Three steps: capture a
 * label image (or, offline, pick a sample label), review the hierarchical
 * ingredient tree — parent totals, folded blend children, per-row confidence,
 * editable provenance — then confirm to persist the product and reach the list
 * and Doctor Sheet. Every product entered here appears on the list; nothing is
 * silently dropped (§4.1). Runs fully offline against fixtures (§7).
 */

type Step = "capture" | "review";

/** Neutral, non-alarmist copy for each §6 validation flag (§8). */
const FLAG_LABEL: Record<ExtractionValidationFlag, string> = {
  blend_inferred_amount_rejected:
    "A blend member's amount was dropped — blends don't list each amount.",
  clinical_language_detected:
    "Extracted label text may include claims or instructions. Check it against the physical label.",
  phi_detected: "Personal info was removed from the scan.",
  low_confidence: "Some of this scan is uncertain — please check it.",
  unit_unmapped: "An unrecognized unit was left as-is for you to confirm.",
};

/** Offline sample labels — the no-API-key path (§7). Each maps to a fixture. */
const SAMPLE_LABELS: Array<{ key: string; name: string; blurb: string }> = [
  { key: "centrum", name: "Centrum-style multivitamin", blurb: "Many nutrients + a blend" },
  { key: "metformin", name: "Metformin 500 mg", blurb: "A single-active Rx" },
  { key: "blend", name: "Proprietary blend supplement", blurb: "Folded blend members" },
];

/** Return a new ingredient tree with the node at `path` patched. Pure. */
function patchNodeAt(
  nodes: readonly IngredientNode[],
  path: number[],
  patch: ProvenancePatch,
): IngredientNode[] {
  const [head, ...rest] = path;
  return nodes.map((node, i) => {
    if (i !== head) return node;
    if (rest.length === 0) {
      return {
        ...node,
        provenance: {
          ...node.provenance,
          ...(patch.source_text !== undefined
            ? { source_text: patch.source_text }
            : {}),
          ...(patch.has_source_evidence !== undefined
            ? { has_source_evidence: patch.has_source_evidence }
            : {}),
        },
      };
    }
    return { ...node, children: patchNodeAt(node.children, rest, patch) };
  });
}

function newProductId(): string {
  const rand = Math.floor(Math.random() * 1e9).toString(36);
  return `x_${rand}${(globalThis.performance?.now?.() ?? 0).toString(36).replace(".", "")}`;
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

export function ExtractFlow() {
  const router = useRouter();
  const [draft, setDraft] = useState<AddedProduct | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("capture");
  const [extraction, setExtraction] = useState<LabelExtraction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runExtraction(payload: {
    imageBase64: string;
    mediaType: string;
    fixtureKey?: string;
  }) {
    if (payload.fixtureKey) setPreview(null);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Couldn't read that label.");
      }
      const data = (await res.json()) as { extraction: LabelExtraction };
      setExtraction(data.extraction);
      const record = extractionToAddedProduct({extraction: data.extraction, productName: "New entry", id: newProductId()});
      record.product.facts_confirmed = false;
      setDraft(record);
      setStep("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that label.");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File) {
    // A phone photo is several megabytes: scale it down in the browser first, as the
    // bottle check does. A file the browser cannot decode is sent as it is.
    const prepared = await preparePhoto(file).catch(() => null);
    if (prepared) URL.revokeObjectURL(prepared.url);
    const imageBase64 = prepared?.base64 ?? await fileToBase64(file);
    const mediaType = prepared?.mediaType ?? (file.type || "image/png");
    setPreview(`data:${mediaType};base64,${imageBase64}`);
    await runExtraction({ imageBase64, mediaType });
  }

  return (
    <div className="flex flex-col gap-6" data-testid="extract-flow" data-step={step}>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {step === "capture" ? "Scan a label" : "Check what we read"}
        </h1>
        <ol aria-label="Progress" className="mt-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {(["Upload", "Check", "Save"] as const).map((label, i) => {
            const current = (step === "capture" ? 0 : 1) === i;
            return <li key={label} aria-current={current ? "step" : undefined} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className="h-px w-6 bg-border" />}
              <span className={"grid size-6 place-items-center rounded-full border " + (current ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{i + 1}</span>
              <span className={current ? "text-foreground" : undefined}>{label}</span>
            </li>;
          })}
        </ol>
      </header>

      {step === "capture" && (
        <div className="flex flex-col gap-6">
          <label
            data-testid="photo-input-label"
            className="flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed border-border-strong bg-background px-6 py-12 text-center transition-colors hover:border-primary hover:bg-accent focus-within:ring-2 focus-within:ring-ring"
          >
            <span aria-hidden className="grid size-12 place-items-center rounded-full border border-border text-2xl text-primary">+</span>
            <span className="text-base font-semibold text-foreground">
              {busy ? "Reading the label…" : "Take or upload a label photo"}
            </span>
            <span className="text-sm text-muted-foreground">
              The whole facts panel, in frame.
            </span>
            <input
              data-testid="photo-input"
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onFile(file);
              }}
            />
          </label>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              No photo handy? Try a sample label
            </p>
            <div className="flex flex-col divide-y divide-border" data-testid="sample-labels">
              {SAMPLE_LABELS.map((sample) => (
                <button
                  key={sample.key}
                  type="button"
                  data-testid="sample-label"
                  data-fixture={sample.key}
                  disabled={busy}
                  onClick={() =>
                    void runExtraction({
                      imageBase64: "",
                      mediaType: "image/png",
                      fixtureKey: sample.key,
                    })
                  }
                  className="flex min-h-14 flex-col gap-0.5 py-3 text-left text-sm transition-colors hover:text-primary disabled:opacity-50"
                >
                  <span className="font-medium text-foreground">{sample.name}</span>
                  <span className="text-xs text-muted-foreground">{sample.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div data-testid="extract-error" role="alert" className="flex flex-col gap-2 rounded-md bg-surface-hover p-4 text-sm">
              <p>{error}</p>
              <Link href="/add" className="self-start font-medium text-primary underline underline-offset-4">Add it by search instead</Link>
            </div>
          )}
        </div>
      )}

      {step === "review" && preview && <a href={preview} target="_blank" rel="noreferrer" className="self-start text-sm text-primary underline underline-offset-4">Open source label image</a>}
      {step === "review" && extraction && draft && <div data-testid="extract-review" className="flex flex-col gap-4">
        {extraction.validation_flags.length > 0 && <ul data-testid="validation-flags" className="flex flex-col gap-2">{extraction.validation_flags.map(flag => <li key={flag} data-testid="validation-flag" data-flag={flag} className="border-l-2 border-border-strong pl-3 text-sm">{FLAG_LABEL[flag]}</li>)}</ul>}
        <RecordEditor initial={draft} creating onCancel={() => {setDraft(null); setPreview(null); setExtraction(null); setStep("capture");}}
          onSave={record => {saveAddedProduct(record); router.push(`/medications?added=${encodeURIComponent(record.product.id)}`);}}
          sourceEvidence={(product, patch) => <details open>
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">Ingredients and source evidence</summary>
            <ul className="divide-y divide-border" data-testid="ingredient-tree">{product.ingredients.map((node, i) => <ExtractReviewNode key={i} node={node} path={[i]} onProvenanceChange={(path, change) => patch({ingredients: patchNodeAt(product.ingredients, path, change)})} />)}</ul>
          </details>} />
      </div>}
    </div>
  );
}
