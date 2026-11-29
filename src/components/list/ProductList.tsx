"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import {
  updateAddedProduct,
  deleteAddedProduct,
  type AddedProduct,
} from "@/components/add/addedProducts";
import { useAddedProducts } from "@/components/add/useAddedProducts";
import { RecordEditor } from "@/components/record/RecordEditor";
import {
  dangerAction,
  primaryAction,
  secondaryAction,
} from "@/components/shell/styles";
import { ProductRow } from "./ProductRow";
import { ProductDetail } from "./ProductDetail";
import { LabelSource } from "@/components/labels/LabelSource";
import { needsReview } from "./format";
import { needsBottleCheck } from "@/lib/labels/bottle";

const NO_RECORDS: AddedProduct[] = [];

const GROUPS = [
  { key: "rx", title: "Prescription medications", section: 1 },
  { key: "other", title: "OTC medications & supplements", section: 2 },
  { key: "inactive", title: "Inactive items", section: 2 },
] as const;

function inGroup(record: AddedProduct, group: (typeof GROUPS)[number]["key"]) {
  if (group === "inactive") return !record.product.active;
  if (!record.product.active) return false;
  return group === "rx"
    ? record.product.kind === "rx"
    : record.product.kind !== "rx";
}

const WIDE_QUERY = "(min-width: 1024px)";

/** Whether the two-region desktop layout applies (detail in a side rail). */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

/**
 * The record the add flow just saved (/medications?added=<id>). Read through
 * useSearchParams, not window.location: Next updates the browser URL only after
 * the new route commits. Callers render inside <Suspense> so the route stays static.
 */
function useJustAdded(records: AddedProduct[]): AddedProduct | undefined {
  const addedId = useSearchParams().get("added");
  return records.find((r) => r.product.id === addedId);
}

function AddedMessage({ records }: { records: AddedProduct[] }) {
  const added = useJustAdded(records);
  return added ? `Added ${added.product.label_name} to your list.` : null;
}

/** Returns focus to where the add flow left off: the new row, or the add link on cancel. */
function AddFlowFocus({ records, loaded }: { records: AddedProduct[]; loaded: boolean }) {
  const addedId = useJustAdded(records)?.product.id;
  const cancelled = useSearchParams().has("cancelled");
  useEffect(() => {
    if (!loaded || !cancelled) return;
    document.querySelector<HTMLAnchorElement>('[data-testid="add-link"]')?.focus();
  }, [loaded, cancelled]);
  useEffect(() => {
    if (!addedId) return;
    const row = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-product-id]")).find(el => el.dataset.productId === addedId);
    row?.focus();
    row?.scrollIntoView({block: "nearest"});
  }, [addedId]);
  return null;
}

/** First run: the two ways to add, and nothing else. */
function EmptyState() {
  const choice =
    "flex min-h-14 items-center justify-between gap-3 py-3 font-semibold text-primary transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <section data-testid="list-empty" aria-labelledby="empty-title" className="flex flex-col gap-3">
      <h2 id="empty-title" className="text-xl font-semibold tracking-tight">
        Start your list
      </h2>
      <p className="max-w-prose text-muted-foreground">
        Add each prescription, over-the-counter medicine and supplement you take.
      </p>
      <nav aria-label="Ways to add" className="flex flex-col divide-y divide-border border-y border-border">
        <Link href="/add" data-testid="add-link" className={choice}>
          Search or type a name <span aria-hidden>›</span>
        </Link>
        <Link href="/extract" data-testid="scan-link" className={choice}>
          Scan a label <span aria-hidden>›</span>
        </Link>
      </nav>
    </section>
  );
}

export function ProductList() {
  const stored = useAddedProducts();
  const wide = useWideLayout();
  const records = stored.status === "ready" ? stored.records : NO_RECORDS;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const error =
    actionError ??
    (stored.status === "error"
      ? "Your stored list could not be read. It has not been changed. Restore a valid copy before editing."
      : null);
  const selected = records.find((r) => r.product.id === selectedId) ?? null;
  const active = records.filter((r) => r.product.active);
  const reviewCount = active.filter(needsReview).length;
  function update(record: AddedProduct) {
    updateAddedProduct(record);
    setEditing(false);
    setActionMessage("Changes saved.");
    // On a phone the editor stands in for the list; saving returns to the row.
    if (!wide) close();
  }
  /**
   * Open a record: on a phone straight into its editor, which replaces the
   * list; on a wide screen into the side rail, where tapping again keeps it.
   */
  function open(id: string) {
    if (editing) return;
    setSelectedId(id);
    setDeleting(false);
    if (!wide) setEditing(true);
  }
  function remove() {
    if (!selected) return;
    try {
      deleteAddedProduct(selected.product.id);
      setSelectedId(null);
      setDeleting(false);
      setActionMessage("Item deleted.");
    } catch {
      setActionError("Could not delete. Your saved list has not been changed.");
    }
  }
  function close() {
    const id = selectedId;
    setSelectedId(null);
    setDeleting(false);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>(`[data-product-id="${CSS.escape(id ?? "")}"]`)
        ?.focus(),
    );
  }

  const statusActions = selected && <>
    <button
      className={secondaryAction}
      onClick={() => {
        try {
          update({
            ...selected,
            product: {
              ...selected.product,
              active: !selected.product.active,
            },
          });
        } catch {
          setActionError("Could not save status. Please retry.");
        }
      }}
    >
      {selected.product.active ? "Mark inactive" : "Reactivate"}
    </button>
    <button
      className={`${dangerAction} sm:ml-auto`}
      onClick={() => setDeleting(true)}
    >
      Delete
    </button>
  </>;
  const firstToConfirm = active.find(needsReview);
  const detail = selected && (
    <aside
      data-testid="detail-rail"
      aria-label={`${selected.product.label_name} details`}
      className={`min-w-0 ${wide ? "sticky top-20 self-start border-l border-border pl-6" : ""}`}
    >
      {editing ? (
        <>
          {/* A phone opens the editor straight from the row, so the label shows here too. */}
          {selected.product.label_reference && (
            <div className="mb-6">
              <LabelSource
                key={selected.product.id}
                testId="saved-label"
                lead="Added from"
                id={selected.product.label_reference.id}
                entryDate={selected.product.label_reference.entry_date}
                name={selected.product.label_name}
              />
            </div>
          )}
          <RecordEditor
            key={selected.product.id}
            initial={selected}
            onCancel={() => { setEditing(false); if (!wide) close(); }}
            onSave={update}
          />
          {!wide && <div className="mt-10 flex flex-wrap gap-2 border-t border-border pt-6">{statusActions}</div>}
        </>
      ) : (
        <>
          <ProductDetail record={selected} onClose={close} />
          <div className="mt-5 flex flex-wrap gap-2">
            {/* The bottle check sits at the top of the editor; an unchecked label leads with it. */}
            {needsBottleCheck(selected.product) && (
              <button className={primaryAction} data-testid="check-bottle" onClick={() => setEditing(true)}>
                Check against my bottle
              </button>
            )}
            <button className={needsBottleCheck(selected.product) ? secondaryAction : primaryAction} onClick={() => setEditing(true)}>
              Edit details
            </button>
            {statusActions}
          </div>
        </>
      )}
      {deleting && (
        <section
          role="alertdialog"
          aria-label="Delete this item?"
          aria-describedby="delete-description"
          className="mt-4 rounded-md bg-surface-hover p-4"
        >
          <h2 className="font-semibold">Delete this item?</h2>
          <p id="delete-description" className="my-3 text-sm">
            Permanently delete {selected.product.label_name} and its
            directions from this list? This cannot be undone. Mark
            inactive to keep a record instead.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              autoFocus
              className={secondaryAction}
              onClick={() => setDeleting(false)}
            >
              Keep item
            </button>
            <button
              className={`${secondaryAction} text-destructive`}
              onClick={remove}
            >
              Delete permanently
            </button>
          </div>
        </section>
      )}
    </aside>
  );

  return (
    <div
      data-testid="home-list"
      data-count={active.length}
      className="flex min-w-0 flex-col gap-6"
    >
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Medications & supplements
          </h1>
          {reviewCount > 0 && firstToConfirm && (
            <button
              type="button"
              data-testid="review-count"
              className="-mx-2 min-h-11 self-start rounded-md px-2 text-left text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                const id = firstToConfirm.product.id;
                open(id);
                requestAnimationFrame(() =>
                  document.querySelector<HTMLButtonElement>(`[data-product-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" }),
                );
              }}
            >
              {reviewCount} with details to confirm ›
            </button>
          )}
        </div>
        {records.length > 0 && (
          <nav
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-row-reverse"
            aria-label="List actions"
          >
            <Link href="/add" data-testid="add-link" className={primaryAction}>
              Add
            </Link>
            <Link href="/extract" data-testid="scan-link" className={secondaryAction}>
              Scan a label
            </Link>
          </nav>
        )}
      </header>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-sm empty:hidden">
        {actionMessage || (
          <Suspense fallback={null}>
            <AddedMessage records={records} />
          </Suspense>
        )}
      </p>
      <Suspense fallback={null}>
        <AddFlowFocus records={records} loaded={stored.status !== "loading"} />
      </Suspense>
      {stored.status === "ready" && !records.length && !error && <EmptyState />}
      {records.length > 0 && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div
            data-testid="list-region"
            className={`flex min-w-0 flex-col gap-6 ${editing && !wide ? "hidden" : ""}`}
          >
            {GROUPS.map((group) => {
              const rows = records.filter((r) => inGroup(r, group.key));
              if (!rows.length) return null;
              return (
                <section
                  key={group.key}
                  data-testid="list-group"
                  data-section={group.section}
                  aria-labelledby={`group-${group.key}`}
                >
                  <h2
                    id={`group-${group.key}`}
                    className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {group.title}
                  </h2>
                  <ul className="flex flex-col divide-y divide-border">
                    {rows.map((record) => (
                      <li key={record.product.id} className="flex flex-col">
                        <ProductRow
                          record={record}
                          selected={selectedId === record.product.id}
                          onSelect={() => open(record.product.id)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {editing && wide && (
              <p className="text-sm text-muted-foreground">
                Save or cancel your edits before selecting another item.
              </p>
            )}
          </div>
          {wide && selected ? (
            detail
          ) : wide ? (
            <p
              data-testid="detail-empty"
              className="hidden self-start border-l border-border pl-6 pt-1 text-sm text-muted-foreground lg:block"
            >
              Select an item to see or edit it.
            </p>
          ) : null}
          {!wide && editing && detail}
        </div>
      )}
    </div>
  );
}
