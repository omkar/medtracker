/**
 * Framework-agnostic HTML renderer for the Doctor Sheet (§5.4). Produces a
 * self-contained, escaped HTML string from a `SheetModel`, structured so the
 * print stylesheet (`sheet-print.css`) can enforce the scaling promise: the
 * four sections render in order, the product list stays together on page 1,
 * and the ingredient sections (3 and 4) follow it, on page 1 when they fit.
 *
 * Kept UI-library-free on purpose — the Next.js sheet route (integration) can
 * render the same structure in JSX; this module lets the section ordering,
 * page partition, and large-print variant be unit-tested with no app.
 *
 * §8: the sheet states facts only, never a diagnosis or advice (owner
 * decision 2026-10-21: no disclaimer footer on the printout).
 */
import type {
  SheetCombinedRow,
  SheetDetailEntry,
  SheetModel,
  SheetProductRow,
} from "./model";
import { SUMMARY } from "../naming";

export interface RenderOptions {
  /** Emit the large-type accessibility variant (§7.3 large-type mode). */
  largePrint?: boolean;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function productRowsHtml(rows: SheetProductRow[]): string {
  if (rows.length === 0) {
    return '<p class="sheet__empty">None recorded.</p>';
  }
  const body = rows
    .map(
      (r) =>
        `<tr><td class="sheet__product-name">${esc(r.productName)}</td>` +
        `<td class="sheet__regimen">${esc(r.regimenSummary)}</td></tr>`,
    )
    .join("");
  // Sections 1 and 2 share fixed column widths, so their columns line up.
  return `<table class="sheet__table sheet__table--products"><colgroup><col class="sheet__col-name"><col></colgroup><thead><tr><th scope="col">Medication or supplement</th><th scope="col">Directions</th></tr></thead><tbody>${body}</tbody></table>`;
}

function combinedHtml(rows: SheetCombinedRow[]): string {
  const body = rows
    .map((r) => {
      const note = r.aboveUlNote
        ? `<div class="sheet__ul-note" data-above-ul="true">${esc(r.aboveUlNote)}</div>`
        : "";
      const parts = r.sources
        .map(
          (source) =>
            `<li class="sheet__source"><span class="sheet__source-product">${esc(source.productName)}</span>: ` +
            `${esc(source.ingredientName)} <span class="sheet__source-amount">${esc(source.amountDisplay)}</span></li>`,
        )
        .join("");
      return (
        `<tr data-tier="${esc(r.tier)}" data-substance="${esc(r.substance)}"><td class="sheet__substance">${esc(r.displayName)}</td>` +
        `<td class="sheet__total">${esc(r.totalDisplay)}${note}</td>` +
        `<td class="sheet__sources"><ul class="sheet__source-list">${parts}</ul></td></tr>`
      );
    })
    .join("");
  return `<table class="sheet__table sheet__table--combined"><colgroup><col class="sheet__col-substance"><col class="sheet__col-total"><col></colgroup><thead><tr><th scope="col">Ingredient</th><th scope="col">Per day</th><th scope="col">From</th></tr></thead><tbody>${body}</tbody></table>`;
}

function detailHtml(entries: SheetDetailEntry[]): string {
  return entries
    .map((entry) => {
      const items = entry.ingredients
        .map(
          (ing) =>
            `<li class="sheet__ingredient" data-depth="${ing.depth}" data-section="${esc(
              ing.labelSection,
            )}"${ing.isBlend ? ' data-blend="true"' : ""}>` +
            `<span class="sheet__ingredient-name">${esc(ing.name)}</span> ` +
            `<span class="sheet__ingredient-amount">${esc(ing.amountDisplay)}</span></li>`,
        )
        .join("");
      return (
        `<div class="sheet__detail" data-basis="${entry.basis}"><h3 class="sheet__detail-name">${esc(entry.productName)}${entry.servingNote ? ` <span class="sheet__serving-note">· ${esc(entry.servingNote)}</span>` : ""}</h3>` +
        `<ul class="sheet__ingredients">${items}</ul></div>`
      );
    })
    .join("");
}

/** The date the sheet was prepared ("Oct 18, 2026"); a reader has no use for the time. Falls back to the raw value. */
function formatGenerated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", { dateStyle: "medium" });
}

export function renderSheetHtml(model: SheetModel, opts: RenderOptions = {}): string {
  const rootClass = opts.largePrint ? "sheet sheet--large-print" : "sheet";
  const meta = [
    model.personName
      ? esc(model.personName)
      : 'Name <span class="sheet__write-in" aria-hidden="true"></span>',
    `Prepared ${esc(formatGenerated(model.generatedAt))}`,
  ].join(" · ");

  let shown = 0;
  const heading = () => ++shown;
  const detail = model.section3Detail.filter((entry) => entry.ingredients.length > 0);
  return (
    `<article class="${rootClass}">` +
    `<header class="sheet__header"><h1 class="sheet__title">${SUMMARY.printed}</h1>` +
    `<p class="sheet__meta">${meta}</p></header>` +
    `<section class="sheet__section sheet__section--rx" data-section="1">` +
    `<h2 class="sheet__heading">${heading()} · Prescriptions</h2>${productRowsHtml(model.section1)}</section>` +
    `<section class="sheet__section sheet__section--otc" data-section="2">` +
    `<h2 class="sheet__heading">${heading()} · Over-the-counter &amp; supplements</h2>${productRowsHtml(model.section2)}</section>` +
    // The ingredient sections appear only when some product has ingredients.
    (detail.length === 0 ? "" :
      `<section class="sheet__section sheet__fine-print" data-section="3">` +
      `<h2 class="sheet__heading">${heading()} · Ingredients by product</h2>` +
      `${detailHtml(detail)}</section>` +
      `<section class="sheet__section sheet__section--combined" data-section="4">` +
      `<h2 class="sheet__heading">${heading()} · Combined across products</h2>` +
      (model.section4Combined.length === 0
        ? `<p class="sheet__empty">No recorded ingredient comes from more than one product.</p>`
        : `<p class="sheet__empty">Ingredients that come from more than one product, added up per day, and any daily amount at or above the NIH upper intake level. Ingredient names not in the substance list are never added up.</p>${combinedHtml(model.section4Combined)}`) +
      `</section>`) +
    // A line for the clinician who goes through it with the person.
    `<footer class="sheet__footer" data-testid="sheet-reviewed">Reviewed by <span class="sheet__write-in" aria-hidden="true"></span>` +
    ` Date <span class="sheet__write-in sheet__write-in--short" aria-hidden="true"></span></footer>` +
    `</article>`
  );
}
