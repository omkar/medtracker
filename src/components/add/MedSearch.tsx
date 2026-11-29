"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeQuery, type MedSuggestion } from "@/lib/normalize";
import type { LabelHit } from "@/lib/labels/dsld";
import { BarcodeScanner } from "./BarcodeScanner";

const UPC_RE = /^[\d\s-]{12,15}$/u;

/**
 * Supplement labels from the NIH label database, by name, brand or barcode
 * number, fetched as the person types. A scanned barcode with exactly one
 * label opens it directly.
 */
function useLabelHits(query: string, onSingleBarcodeHit: (hit: LabelHit, barcode: string) => void, onBarcodeMiss: (barcode: string) => void) {
  const [state, setState] = useState<{ query: string; hits: LabelHit[]; error: string | null }>({ query: "", hits: [], error: null });
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/labels/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => res.json() as Promise<{ hits: LabelHit[]; error?: string }>)
        .then((data) => {
          setState({ query: q, hits: data.hits, error: data.error ?? null });
          if (!UPC_RE.test(q) || data.error) return;
          if (data.hits.length === 1) onSingleBarcodeHit(data.hits[0]!, q);
          else if (data.hits.length === 0) onBarcodeMiss(q);
        })
        .catch(() => {});
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, onSingleBarcodeHit, onBarcodeMiss]);
  return state.query === query.trim() ? state : { query, hits: [], error: null };
}

/**
 * Autocomplete for manual add (§5.1). Renders *consumer buckets only* — never
 * raw RxNorm strings. Typing `metformin 500` shows exactly the four buckets;
 * a brand alias (Glucophage) resolves to the same consumer buckets. The
 * unknown-release row is styled as a calm escape hatch, never an alarm. Manual
 * entry sits after the matches, so the catalog path is read first.
 */
export function MedSearch({
  onSelect,
  onSelectLabel,
  onBarcodeMiss,
  onManual,
}: {
  onSelect: (suggestion: MedSuggestion, query: string) => void;
  /** `barcode` is the number that found the label, or null for a pick by name. */
  onSelectLabel: (hit: LabelHit, barcode: string | null) => void;
  /** A barcode no label in the database carries. */
  onBarcodeMiss: (barcode: string) => void;
  onManual: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const isBarcode = UPC_RE.test(query.trim());
  const suggestions = useMemo(() => (isBarcode ? [] : normalizeQuery(query)), [query, isBarcode]);
  const typed = query.trim();
  const openSingle = useCallback((hit: LabelHit, barcode: string) => onSelectLabel(hit, barcode), [onSelectLabel]);
  const labels = useLabelHits(query, openSingle, onBarcodeMiss);
  const searched = labels.query === typed && typed.length >= 3;

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="med-search" className="font-medium text-foreground">
        Search medications or enter a name
      </label>
      <input
        id="med-search"
        data-testid="med-search-input"
        type="search"
        autoComplete="off"
        autoFocus
        placeholder="e.g. metformin 500, or a supplement's name"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="min-h-12 w-full rounded-lg border border-border-strong bg-background px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
      />

      <BarcodeScanner onCode={setQuery} />

      {typed.length > 0 && suggestions.length === 0 && (!searched || labels.hits.length === 0) ? (
        <p data-testid="med-search-empty" className="text-sm text-muted-foreground">
          {isBarcode ? (searched ? "No label in the database has that barcode. Search for the product by name, and you can check the closest label against your bottle with a photo." : "Looking up that barcode…") : "No match in the catalog."}
        </p>
      ) : null}

      {suggestions.length > 0 ? (
        <ul
          data-testid="med-search-results"
          aria-label="Medication buckets"
          className="-mx-4 flex flex-col divide-y divide-border sm:mx-0"
        >
          {suggestions.map((suggestion) => (
            <li key={suggestion.id} role="presentation">
              <button
                type="button"
                data-testid="med-suggestion"
                data-release={suggestion.release_bucket}
                data-unknown={suggestion.is_unknown_option ? "true" : "false"}
                onClick={() => onSelect(suggestion, query)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover focus-visible:bg-accent focus-visible:outline-none"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={"text-base font-medium " + (suggestion.is_unknown_option ? "text-muted-foreground" : "text-foreground")}>
                    {suggestion.display_name}
                  </span>
                  {suggestion.form_label ? (
                    <span className="text-sm text-muted-foreground">
                      {suggestion.form_label}
                    </span>
                  ) : null}
                  {suggestion.hint ? (
                    <span className="text-xs text-muted-foreground">
                      {suggestion.hint}
                    </span>
                  ) : null}
                </span>
                <span aria-hidden className="text-muted-foreground">›</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {labels.hits.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Supplement labels</h2>
          <ul data-testid="label-results" aria-label="Supplement labels" className="-mx-4 flex flex-col divide-y divide-border sm:mx-0">
            {labels.hits.map((hit) => (
              <li key={hit.id} role="presentation">
                <button
                  type="button"
                  data-testid="label-result"
                  onClick={() => onSelectLabel(hit, isBarcode ? typed : null)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover focus-visible:bg-accent focus-visible:outline-none"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-base font-medium text-foreground">{hit.name}</span>
                    <span className="text-sm text-muted-foreground">{[hit.brand, `label from ${hit.entryDate.slice(0, 4)}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span aria-hidden className="text-muted-foreground">›</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {labels.error ? <p className="text-sm text-muted-foreground">{labels.error}</p> : null}

      <button
        type="button"
        className="min-h-11 self-start rounded-md px-1 text-left text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onManual(typed)}
      >
        {typed ? `Enter “${typed}” manually` : "Enter any medication or supplement manually"}
      </button>
    </div>
  );
}
