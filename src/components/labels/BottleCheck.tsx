"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IngredientNode, Product, ServingBasis } from "@/lib/schemas";
import type { LabelHit } from "@/lib/labels/dsld";
import { bottleCheckedText, type BarcodeAnswer } from "@/lib/labels/bottle";
import {
  applyBottle,
  compareWithBottle,
  countChanges,
  defaultChoices,
  mergeReads,
  unsettled,
  type BottleLine,
  type Choice,
  type LabelDifference,
  type PhotoRead,
} from "@/lib/labels/compare";
import { pluralUnit } from "@/lib/forms";
import { formatAmount } from "@/lib/totals/format";
import { BarcodeScanner } from "@/components/add/BarcodeScanner";
import { primaryAction, quietAction, secondaryAction } from "@/components/shell/styles";
import { LineCrop, preparePhoto, type PreparedPhoto } from "./photo";

/**
 * "Is this your bottle?" for a product filled in from the label database.
 *
 * A database label is one printing of a product, and a pick by name says
 * nothing about which printing the person holds, so saving no longer counts as
 * having checked it. This panel is the check, quickest way first:
 *
 *   1. the barcode on the bottle against the label's own (a scan or the
 *      typed number);
 *   2. photos of the facts panel, read and lined up with the label so the
 *      person sees only the lines that differ, each beside their own picture
 *      of it, and settles them in one tap;
 *   3. their own word that they compared it, as a step of its own.
 *
 * Photos live in memory while the panel is open and are never stored (§8).
 */

const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const MAX_PHOTOS = 4;
const control = "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const chip = (on: boolean) => "min-h-11 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  (on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-hover");

function labelDate(entryDate: string | null): string | null {
  const date = entryDate ? new Date(entryDate) : null;
  return date && !Number.isNaN(date.getTime()) ? MONTH.format(date) : null;
}

const amountText = (node: IngredientNode) =>
  node.amount.value !== null && node.amount.unit !== null ? formatAmount(node.amount.value, node.amount.unit, node.amount_basis) : "no amount";

const servingText = (serving: ServingBasis | null) =>
  serving && serving.quantity !== null && serving.unit ? `${serving.quantity} ${pluralUnit(serving.unit, serving.quantity)}` : "not recorded";

/** What each difference is, and the two ways to settle it. */
function describe(difference: Exclude<LabelDifference, { kind: "unread" | "missing" }>): { title: string; detail: string; bottle: string; label: string } {
  switch (difference.kind) {
    case "serving":
      return { title: "Serving size", detail: `Database label: ${servingText(difference.label)}. Your bottle: ${servingText(difference.bottle)}. Every amount is per serving.`,
        bottle: `Use ${servingText(difference.bottle)}`, label: `Keep ${servingText(difference.label)}` };
    case "amount":
      return { title: difference.bottle.node.name, detail: `Database label: ${amountText(difference.label)}. Your bottle: ${amountText(difference.bottle.node)}.`,
        bottle: `Use ${amountText(difference.bottle.node)}`, label: `Keep ${amountText(difference.label)}` };
    case "added":
      return { title: difference.bottle.node.name, detail: `On your bottle (${amountText(difference.bottle.node)}), not on the database label.`,
        bottle: "Add it", label: "Leave it out" };
    case "other_added": {
      const one = difference.bottle.length === 1;
      return { title: "Other ingredients on your bottle", detail: `On your bottle's list, not on the database label: ${difference.bottle.map((node) => node.name).join(", ")}.`,
        bottle: one ? "Add it" : "Add them", label: one ? "Leave it out" : "Leave them out" };
    }
    case "other_unseen": {
      const one = difference.label.length === 1;
      return { title: "Other ingredients not in your photos",
        detail: `${difference.label.map((node) => node.name).join(", ")}. This list wraps around the bottle, so a photo often cuts part of it off. ${one ? "It is" : "They are"} kept unless you say otherwise.`,
        bottle: one ? "It's not on my bottle" : "They're not on my bottle", label: one ? "Keep it" : "Keep them" };
    }
  }
}

export function BottleCheck({ product, onChange, onUseLabel, missedBarcode = null }: {
  product: Product;
  /** Apply the check: the bottle-check mark, and any facts the photos changed. */
  onChange: (patch: Partial<Product>) => void;
  /** Start over from another label that carries the scanned barcode (adding only). */
  onUseLabel?: (hit: LabelHit, barcode: string) => void;
  /** A barcode the person already scanned that no label in the database carries. */
  missedBarcode?: string | null;
}) {
  const reference = product.label_reference!;
  const dated = labelDate(reference.entry_date);
  const [code, setCode] = useState("");
  const [barcode, setBarcode] = useState<{ code: string; answer: Exclude<BarcodeAnswer, { status: "match" }> } | null>(
    missedBarcode ? { code: missedBarcode, answer: { status: "unknown" } } : null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [reads, setReads] = useState<PhotoRead[]>([]);
  const [overrides, setOverrides] = useState<Record<string, Choice>>({});
  const [outcome, setOutcome] = useState<string | null>(null);
  /** The label's facts as they stood before this panel's photo check changed them, so the check can be undone whole. */
  const [beforePhoto, setBeforePhoto] = useState<{ facts: Pick<Product, "ingredients" | "serving">; changed: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // The in-memory pictures go when the panel does.
  const held = useRef<PreparedPhoto[]>([]);
  useEffect(() => { held.current = photos; }, [photos]);
  useEffect(() => () => held.current.forEach((photo) => URL.revokeObjectURL(photo.url)), []);

  const reading = useMemo(() => mergeReads(reads), [reads]);
  const comparison = useMemo(() => (reads.length > 0 ? compareWithBottle(product, reading) : null), [product, reading, reads.length]);
  const choices = useMemo(() => ({ ...(comparison ? defaultChoices(comparison) : {}), ...overrides }), [comparison, overrides]);

  const mark = (method: NonNullable<Product["bottle_check"]>["method"], patch: Partial<Product> = {}) =>
    onChange({ ...patch, bottle_check: { method, checked_at: new Date().toISOString() } });

  function discardPhotos() {
    photos.forEach((photo) => URL.revokeObjectURL(photo.url));
    setPhotos([]);
    setReads([]);
    setOverrides({});
  }

  async function checkBarcode(raw: string) {
    setError(null);
    setBusy("Checking that barcode…");
    try {
      const res = await fetch(`/api/labels/${encodeURIComponent(reference.id)}/barcode?code=${encodeURIComponent(raw)}`);
      const data = (await res.json().catch(() => ({}))) as Partial<BarcodeAnswer> & { error?: string };
      if (!res.ok || !data.status) throw new Error(data.error ?? "Couldn't check that barcode. Try again.");
      if (data.status === "match") {
        setBarcode(null);
        setOutcome(null);
        mark("barcode");
      } else {
        setBarcode({ code: raw, answer: data as Exclude<BarcodeAnswer, { status: "match" }> });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check that barcode. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function addPhotos(files: File[]) {
    const chosen = files.slice(0, MAX_PHOTOS - photos.length);
    if (chosen.length === 0) return;
    setError(null);
    setBusy(chosen.length === 1 ? "Reading your photo. This can take half a minute…" : `Reading ${chosen.length} photos. This can take half a minute…`);
    const results = await Promise.allSettled(chosen.map(async (file) => {
      const photo = await preparePhoto(file);
      try {
        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ imageBase64: photo.base64, mediaType: photo.mediaType }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<PhotoRead> & { error?: string };
        if (!res.ok || !data.extraction || !data.evidence) throw new Error(data.error ?? "Couldn't read that photo.");
        return { photo, read: { extraction: data.extraction, evidence: data.evidence } };
      } catch (e) {
        URL.revokeObjectURL(photo.url);
        throw e;
      }
    }));
    const read = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    const failed = results.find((result) => result.status === "rejected");
    setPhotos((prev) => [...prev, ...read.map((r) => r.photo)]);
    setReads((prev) => [...prev, ...read.map((r) => r.read)]);
    if (failed) setError(failed.reason instanceof Error ? failed.reason.message : "Couldn't read that photo.");
    else if (read.every((r) => r.read.extraction.ingredients.every((node) => node.label_section !== "active"))) {
      setError("We couldn't find a facts panel in that photo. Take one of the Supplement Facts panel, close enough to read the numbers.");
    }
    setBusy(null);
  }

  function apply() {
    if (!comparison) return;
    const changes = countChanges(comparison, choices);
    const next = applyBottle(product, comparison, choices);
    setOutcome(changes === 0 ? "Your photos match this label." : `${changes} ${changes === 1 ? "line" : "lines"} updated to match your bottle.`);
    setBeforePhoto({ facts: { ingredients: product.ingredients, serving: product.serving }, changed: changes > 0 });
    discardPhotos();
    mark("photo", next);
  }

  /**
   * Take a check back. A photo check that changed lines is undone whole, so an
   * unchecked product never carries amounts the label does not have. Once the
   * product was saved and reopened there is nothing to go back to: the person
   * checks again with a photo instead.
   */
  function undo() {
    setOutcome(null);
    setError(null);
    onChange({ ...(product.bottle_check?.method === "photo" ? beforePhoto?.facts : null), bottle_check: null });
    setBeforePhoto(null);
  }

  const photoInput = (
    <input ref={fileRef} data-testid="bottle-photo-input" type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden
      onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void addPhotos(files); }} />
  );
  const pickPhotos = () => fileRef.current?.click();
  const status = (busy || error) && (
    <div className="flex flex-col gap-1">
      {busy && <p role="status" className="text-muted-foreground" data-testid="bottle-busy">{busy}</p>}
      {error && <p role="alert" className="text-destructive" data-testid="bottle-error">{error}</p>}
    </div>
  );

  // --- Photo comparison -------------------------------------------------------
  if (comparison) {
    const crop = (line: BottleLine) => {
      const photo = photos[line.photo];
      const turn = reads[line.photo]?.evidence.turn ?? 0;
      return photo && line.box ? <LineCrop photo={photo} box={line.box} turn={turn} label={`Your photo of the ${line.node.name} line`} /> : null;
    };
    const settle = comparison.differences.filter((d) => d.kind !== "unread" && d.kind !== "missing");
    const missing = comparison.differences.filter((d) => d.kind === "missing");
    const unread = comparison.differences.filter((d) => d.kind === "unread");
    const waiting = unsettled(comparison, choices).length > 0;
    const answerMissing = (side: Choice) => setOverrides((prev) => ({ ...prev, ...Object.fromEntries(missing.map((d) => [d.id, side])) }));
    const missingAnswer = missing.length > 0 && missing.every((d) => choices[d.id] === choices[missing[0]!.id]) ? choices[missing[0]!.id] : undefined;
    const one = missing.length === 1;
    const changes = countChanges(comparison, choices);
    const seen = reading.lines.filter((line) => line.node.label_section === "active").length;
    return (
      <section data-testid="bottle-check" data-state="comparing" aria-label="Check against your bottle" className="flex flex-col gap-4 rounded-md border border-border p-4 text-sm">
        {photoInput}
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold text-foreground">Your bottle and this label</h3>
          <p className="text-muted-foreground" data-testid="bottle-summary">
            {seen === 0 ? "No facts-panel lines were read from your photos."
              : comparison.differences.length === 0 ? `Your photos show all ${comparison.labelLines} lines of this label with the same amounts.`
              : `${comparison.same} of this label's ${comparison.labelLines} lines match your photos. ${settle.length + missing.length + unread.length} to look at.`}
          </p>
        </div>
        {settle.length > 0 && (
          <ul className="flex flex-col" data-testid="bottle-differences">
            {settle.map((difference) => {
              const text = describe(difference);
              const line = difference.kind === "amount" || difference.kind === "added" ? difference.bottle : null;
              return (
                <li key={difference.id} data-testid="bottle-difference" data-kind={difference.kind} className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0 first:pt-0">
                  <p className="font-medium text-foreground">{text.title}</p>
                  {line && crop(line)}
                  <p className="text-muted-foreground">{text.detail}</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={text.title}>
                    {(["bottle", "label"] as const).map((side) => (
                      <button key={side} type="button" aria-pressed={choices[difference.id] === side} className={chip(choices[difference.id] === side)}
                        onClick={() => setOverrides((prev) => ({ ...prev, [difference.id]: side }))}>{text[side]}</button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {missing.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-border pt-3" data-testid="bottle-missing">
            <p className="font-medium text-foreground">{one ? "One line on this label isn't in your photos" : `${missing.length} lines on this label aren't in your photos`}</p>
            <p>{missing.map((d) => `${d.label.name} ${amountText(d.label)}`).join(" · ")}</p>
            <p className="text-muted-foreground" data-testid={comparison.partial ? "bottle-partial" : undefined}>
              {comparison.partial ? "Your photos show only part of this label. " : ""}
              If the facts panel wraps around the bottle, add a photo of the rest. Otherwise, say whether {one ? "it is" : "they are"} on your bottle.
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lines not in your photos">
              {photos.length < MAX_PHOTOS && <button type="button" className={chip(false)} disabled={busy !== null} onClick={pickPhotos}>Add a photo of the rest</button>}
              <button type="button" aria-pressed={missingAnswer === "bottle"} className={chip(missingAnswer === "bottle")} onClick={() => answerMissing("bottle")}>{one ? "It's not on my bottle" : "They're not on my bottle"}</button>
              <button type="button" aria-pressed={missingAnswer === "label"} className={chip(missingAnswer === "label")} onClick={() => answerMissing("label")}>{one ? "It is on my bottle" : "They are on my bottle"}</button>
            </div>
          </div>
        )}
        {unread.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-border pt-3" data-testid="bottle-unread">
            <p className="font-medium text-foreground">{unread.length === 1 ? "One amount we couldn't read" : `${unread.length} amounts we couldn't read`}</p>
            <p className="text-muted-foreground">These stay as the database label has them. Check them against your bottle yourself.</p>
            <ul className="flex flex-col gap-3">
              {unread.map((difference) => (
                <li key={difference.id} className="flex flex-col gap-1.5">
                  <span>{difference.label.name}: the label says {amountText(difference.label)}</span>
                  {crop(difference.bottle)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {status}
        <div className="flex flex-wrap gap-2">
          {seen > 0 && (
            <button type="button" className={primaryAction} data-testid="bottle-apply" disabled={busy !== null || waiting} onClick={apply}>
              {changes === 0 ? "Mark as checked" : `Update ${changes} ${changes === 1 ? "line" : "lines"} to match my bottle`}
            </button>
          )}
          {photos.length < MAX_PHOTOS && <button type="button" className={secondaryAction} disabled={busy !== null} onClick={pickPhotos}>Add another photo</button>}
          <button type="button" className={quietAction} disabled={busy !== null} onClick={() => { discardPhotos(); setError(null); }}>Cancel</button>
        </div>
        {waiting && <p className="text-muted-foreground" data-testid="bottle-waiting">Answer for the {one ? "line" : "lines"} not in your photos to finish.</p>}
        <p className="text-xs text-muted-foreground">Your photos are read and then discarded. They are not saved.</p>
      </section>
    );
  }

  // --- Already checked --------------------------------------------------------
  const checked = bottleCheckedText(product);
  if (checked) {
    const byPhoto = product.bottle_check!.method === "photo";
    // A photo check that changed lines can only be undone while its "before" is still held.
    const canUndo = !byPhoto || beforePhoto !== null;
    return (
      <section data-testid="bottle-check" data-state={product.bottle_check!.method} aria-label="Check against your bottle" className="flex flex-col gap-2 rounded-md border border-border p-4 text-sm">
        {photoInput}
        <p className="font-medium text-foreground" data-testid="bottle-checked">{checked}</p>
        {outcome && <p className="text-muted-foreground" data-testid="bottle-outcome">{outcome}</p>}
        {product.bottle_check!.method === "barcode" && dated && (
          <p className="text-muted-foreground">The database entered this label in {dated}. If the numbers on your bottle look different, check it with a photo.</p>
        )}
        {status}
        <div className="-mx-4 flex flex-wrap">
          {(!byPhoto || !canUndo) && (
            <button type="button" className={`${quietAction} text-primary`} disabled={busy !== null} onClick={pickPhotos}>{byPhoto ? "Check again with a photo" : "Check with a photo"}</button>
          )}
          {canUndo && (
            <button type="button" className={quietAction} data-testid="bottle-undo" onClick={undo}>{byPhoto && beforePhoto?.changed ? "Undo, and go back to the label's amounts" : "Undo this check"}</button>
          )}
        </div>
      </section>
    );
  }

  // --- Not checked yet --------------------------------------------------------
  const noExactBottle = barcode?.answer.status === "unknown";
  const others = barcode?.answer.status === "different" ? barcode.answer.others : [];
  return (
    <section data-testid="bottle-check" data-state="unchecked" aria-label="Check against your bottle" className="flex flex-col gap-4 rounded-md border border-border p-4 text-sm">
      {photoInput}
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-foreground">{noExactBottle ? "We don't have your exact bottle" : "Is this your bottle?"}</h3>
        <p className="text-muted-foreground">
          {noExactBottle
            ? `No label in the database has that barcode, so this is the closest match by name${dated ? `, entered in ${dated}` : ""}. Take a photo of the Supplement Facts panel on your bottle and you'll see only the lines that differ.`
            : `${dated ? `The database entered this label in ${dated}. ` : ""}The same product is often reprinted with different amounts, so check it against the bottle you have.`}
        </p>
      </div>

      {others.length > 0 && (
        <div className="flex flex-col gap-2 border-l-2 border-primary pl-3" data-testid="bottle-other-label">
          <p>That barcode belongs to a different label{onUseLabel ? ":" : ". Check this one with a photo to see what differs, or delete it and add your bottle by its barcode."}</p>
          {onUseLabel && others.map((hit) => (
            <button key={hit.id} type="button" className={`${secondaryAction} h-auto flex-col items-start self-start py-2 text-left`} onClick={() => onUseLabel(hit, barcode!.code)}>
              <span>Use {hit.name}</span>
              <span className="text-xs font-normal text-muted-foreground">{[hit.brand, `label from ${hit.entryDate.slice(0, 4)}`].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      )}

      {noExactBottle ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryAction} data-testid="bottle-photo" disabled={busy !== null} onClick={pickPhotos}>Take or choose photos</button>
          <button type="button" className={quietAction} onClick={() => { setBarcode(null); setError(null); }}>Try another barcode</button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <BarcodeScanner label="Scan the barcode on your bottle" onCode={(found) => { setCode(found); void checkBarcode(found); }} />
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1 sm:max-w-xs">
                <span className="text-muted-foreground">Or type the number under the barcode</span>
                <input data-testid="bottle-barcode-input" aria-label="Barcode number" className={control} inputMode="numeric" autoComplete="off" value={code}
                  onChange={(e) => setCode(e.target.value)}
                  // Enter checks the barcode; it must not save the form this panel sits in.
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (code.trim()) void checkBarcode(code); } }} />
              </label>
              <button type="button" className={secondaryAction} data-testid="bottle-barcode-check" disabled={busy !== null || !code.trim()} onClick={() => void checkBarcode(code)}>Check</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryAction} data-testid="bottle-photo" disabled={busy !== null} onClick={pickPhotos}>No barcode? Check with a photo</button>
          </div>
        </>
      )}
      {status}
      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <button type="button" className={`${quietAction} -mx-4 self-start text-primary`} data-testid="bottle-by-eye" onClick={() => { setOutcome(null); mark("by_eye"); }}>
          I compared it with my bottle myself
        </button>
      </div>
    </section>
  );
}
