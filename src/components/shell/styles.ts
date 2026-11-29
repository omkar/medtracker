/**
 * Shared action styles for the app screens. Role tokens only (DESIGN.md):
 * the single blue accent marks the one primary action on a screen; everything
 * else is a hairline outline or a quiet text action. 44px minimum targets.
 */
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

export const primaryAction = `${base} bg-primary text-primary-foreground hover:bg-primary-hover`;
export const secondaryAction = `${base} border border-border bg-background text-foreground hover:border-border-strong hover:bg-surface-hover`;
export const quietAction = `${base} text-foreground hover:bg-surface-hover`;
export const dangerAction = `${base} text-destructive hover:bg-surface-hover`;

/** A white card separated by a hairline border, per the crisp separation model. */
export const panel = "rounded-lg border border-border bg-background";
