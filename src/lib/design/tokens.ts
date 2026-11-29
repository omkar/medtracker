/**
 * medtracker design tokens — the single source of truth for color.
 *
 * Authored against docs/PLAN.md §7.3 (owner directive, 2026-07-03):
 * pure-white background, cool neutrals, ONE cool-blue accent, semantic-only
 * state color, clean sans-serif. ZERO warm/cream/paper/terracotta/amber tones,
 * anywhere, ever.
 *
 * Rules for editing this file:
 *  1. Every neutral is cool: Blue channel >= Red channel. No exceptions.
 *  2. The only saturated warm hex permitted is the semantic `destructive` red,
 *     and it is listed in scripts/check-warm-hex.sh's allowlist for that reason.
 *  3. Uncertainty NEVER uses amber/alarm color — it leans neutral gray-blue.
 *  4. Print is black-on-white with no tinted fills (see `print` below).
 *
 * The warm-hex gate (scripts/check-warm-hex.sh) scans this file, tokens.css,
 * tailwind.config.ts, and docs/design/ on every check. Adding a warm hue here
 * fails the build.
 */

/** Cool neutral ramp — blue-leaning grays. White stays pure #FFFFFF. */
export const neutral = {
  white: "#FFFFFF",
  50: "#F8FAFC",
  100: "#F1F5F9",
  200: "#E5E7EB", // §7.3 hairline border baseline
  300: "#CBD5E1",
  400: "#94A3B8",
  500: "#64748B",
  600: "#475569",
  700: "#334155",
  800: "#1E293B",
  900: "#111827", // §7.3 near-black text baseline
} as const;

/** The single crisp cool-blue accent — actions and links only. */
export const accent = {
  DEFAULT: "#2563EB", // §7.3 accent baseline
  hover: "#1D4ED8",
  foreground: "#FFFFFF",
  subtle: "#EFF6FF", // faint cool-blue selection/hover fill, screen only
} as const;

/**
 * Semantic state — meaning only, used sparingly, never decoratively.
 * `uncertain` is deliberately a neutral gray-blue, not an alarm color (§7.3).
 * `destructive` is the one intentionally warm-hued token; it is allowlisted in
 * the warm-hex gate because it is semantic red, not a surface/neutral tone.
 */
export const state = {
  success: "#059669",
  destructive: "#DC2626",
  uncertain: "#64748B", // gray-blue, matches neutral.500 — calm, not alarming
} as const;

/** Print target: pure black-on-white, hairline rules, no tinted fills. */
export const print = {
  ink: "#000000",
  rule: "#000000",
  surface: "#FFFFFF",
} as const;

/** Semantic role tokens consumed by components (map roles -> palette). */
export const semantic = {
  background: neutral.white,
  surface: neutral.white,
  border: neutral[200],
  borderStrong: neutral[300],
  text: neutral[900],
  textMuted: neutral[500],
  textSubtle: neutral[400],
  accent: accent.DEFAULT,
  accentHover: accent.hover,
  accentForeground: accent.foreground,
  accentSubtle: accent.subtle,
  success: state.success,
  destructive: state.destructive,
  uncertain: state.uncertain,
} as const;

export const palette = { neutral, accent, state, print, semantic } as const;

export type Palette = typeof palette;
export default palette;
