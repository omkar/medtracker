/**
 * What the app calls the printable list. One place, so the name can change
 * without hunting through screens. The route stays /sheet.
 */
export const SUMMARY = {
  /** Top menu and short references: "Summary". */
  nav: "Summary",
  /** Screen heading and browser tab. */
  page: "Medication & supplement summary",
  /** Printed heading. */
  printed: "Medication & Supplement Summary",
} as const;
