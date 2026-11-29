/**
 * The Doctor Sheet (docs/PLAN.md §5.4) — the hero artifact. A pure model over
 * (products, regimens) into four significance-ordered sections, a frozen
 * `sheet_snapshot` that renders reproducibly (validation rule 10), and a
 * framework-agnostic HTML renderer paired with the print stylesheet
 * (`sheet-print.css`). The Next.js sheet route and Playwright print e2e wire
 * these into the app at integration.
 */
export * from "./model";
export * from "./render";
export * from "./households";
