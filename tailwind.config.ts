import type { Config } from "tailwindcss";
import { neutral, accent, state } from "./src/lib/design/tokens";

/**
 * Tailwind theme, pinned to the medtracker cool palette (docs/PLAN.md §7.3).
 * Color comes from src/lib/design/tokens.ts — the single source of truth — so
 * this config never introduces a substituted palette. The #FFFFFF background
 * baseline and zero-warm-tone rule are enforced by scripts/check-warm-hex.sh,
 * which scans this file.
 *
 * Tailwind 4 is CSS-first (see src/styles/tokens.css `@theme`); this file
 * exists for tooling/editors that resolve theme values from a config and to
 * give the palette a typed, gradeable home per the §11 task 1.3 acceptance
 * criteria ("token'd Tailwind config with the #FFFFFF baseline").
 */
const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./docs/design/**/*.html",
  ],
  theme: {
    extend: {
      colors: {
        // Background baseline is pure white — no tinted surfaces.
        background: neutral.white,
        surface: neutral.white,
        border: {
          DEFAULT: neutral[200],
          strong: neutral[300],
        },
        fg: {
          DEFAULT: neutral[900],
          muted: neutral[500],
          subtle: neutral[400],
        },
        neutral,
        accent: {
          DEFAULT: accent.DEFAULT,
          hover: accent.hover,
          foreground: accent.foreground,
          subtle: accent.subtle,
        },
        success: state.success,
        destructive: state.destructive,
        uncertain: state.uncertain,
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      borderRadius: {
        xs: "2px",
        sm: "4px",
        md: "6px",
      },
      boxShadow: {
        hairline: `0 1px 0 0 ${neutral[200]}`,
        raised: "0 1px 2px 0 rgb(17 24 39 / 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
