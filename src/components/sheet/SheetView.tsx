"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useAddedProducts } from "@/components/add/useAddedProducts";
import { buildSheetModel, renderSheetHtml } from "@/lib/sheet";
import "@/lib/sheet/sheet-print.css";
import { primaryAction, quietAction, secondaryAction } from "@/components/shell/styles";
import { SUMMARY } from "@/lib/naming";

/**
 * Summary screen: the printable list (docs/PLAN.md §5.4). Reads the anonymous-first
 * localStorage store (the same records the add flow and the extraction review
 * write), builds the significance-ordered sheet model, and renders it with the
 * shared print stylesheet so what's on screen is exactly what prints. The
 * large-print variant (§7.3) and the browser print dialog are one click away.
 *
 * The model is built purely from stored products/regimens (§4) — every product
 * gets a row; only ingredients can be fine print (§5.4).
 */
const NAME_KEY = "medtracker.sheet.person";
function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
function readStoredName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}

export function SheetView() {
  const stored = useAddedProducts();
  const [largePrint, setLargePrint] = useState(false);
  // Lazy state initializers run on the client during hydration, and the stamp
  // is only rendered once client-only storage has loaded, so it never
  // mismatches SSR (§7 offline-first).
  const [generatedAt] = useState(() => new Date().toISOString());
  // The person's name for the header: kept in this browser only, never sent anywhere.
  const storedName = useSyncExternalStore(subscribeStorage, readStoredName, () => "");
  const [typedName, setTypedName] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const personName = typedName ?? storedName;
  function rename(value: string) {
    setTypedName(value);
    try { if (value.trim()) localStorage.setItem(NAME_KEY, value); else localStorage.removeItem(NAME_KEY); } catch { /* storage unavailable: the sheet keeps a write-in line */ }
  }
  const ready = stored.status !== "loading";
  const error =
    stored.status === "error"
      ? "Stored list could not be read. No sheet has been generated."
      : null;
  const records = useMemo(
    () =>
      stored.status === "ready"
        ? stored.records.filter((r) => r.product.active)
        : [],
    [stored],
  );

  const html = useMemo(() => {
    if (!ready || records.length === 0) return "";
    const model = buildSheetModel({
      personName: personName.trim() || null,
      generatedAt,
      products: records.map((r) => r.product),
      regimens: records.map((r) => r.regimen),
    });
    return renderSheetHtml(model, { largePrint });
  }, [ready, records, generatedAt, largePrint, personName]);

  const count = records.length;

  return (
    <div className="flex flex-col gap-5" data-testid="sheet-view" data-count={count}>
      <header className="flex flex-col gap-3 print:hidden">
        <h1 className="sr-only">{SUMMARY.page}</h1>
        {/* One row of controls, so the summary itself starts on the first screen. */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="sheet-print"
            onClick={() => window.print()}
            disabled={count === 0}
            className={primaryAction}
          >
            Print or save PDF
          </button>
          <button
            type="button"
            data-testid="large-print-toggle"
            aria-pressed={largePrint}
            onClick={() => setLargePrint((v) => !v)}
            className={`${secondaryAction} whitespace-nowrap`}
          >
            {largePrint ? "Standard type" : "Large type"}
          </button>
          {!editingName && (
            <button
              type="button"
              data-testid="sheet-name-toggle"
              aria-expanded={false}
              onClick={() => setEditingName(true)}
              className={`${quietAction.replace("px-4", "px-0 sm:px-2")} min-w-0 text-primary hover:bg-transparent hover:underline`}
            >
              <span className="truncate">{personName.trim() ? `Name: ${personName.trim()}` : "Add your name"}</span>
            </button>
          )}
        </div>
        {editingName && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); setEditingName(false); }}
          >
            <input
              aria-label="Your name"
              autoFocus
              className="min-h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
              placeholder="Leave blank to write it in"
              value={personName}
              onChange={(e) => rename(e.target.value)}
            />
            <button type="submit" className={secondaryAction}>Done</button>
          </form>
        )}
      </header>

      {error && <p role="alert">{error}</p>}
      {ready && count === 0 ? (
        <p data-testid="sheet-empty" className="text-muted-foreground">
          Nothing to print yet.{" "}
          <Link href="/add" className="text-primary underline">
            Add a medication
          </Link>{" "}
          or{" "}
          <Link href="/extract" className="text-primary underline">
            scan a label
          </Link>{" "}
          first.
        </p>
      ) : (
        <div
          data-testid="sheet-render"
          className="overflow-x-auto border-t border-border pt-6 print:overflow-visible print:border-0 print:pt-0"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </div>
  );
}
