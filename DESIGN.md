# medtracker — Design System

The pinned, concrete realization of `docs/PLAN.md` §7.3. This document and the
token files it references are **binding**: implementation agents consume these
tokens and never substitute a palette. §7.3 is a hard constraint — pure white
background, cool neutrals, one cool-blue accent, zero warm tones anywhere, ever.

**Canonical source of color:** [`src/lib/design/tokens.ts`](src/lib/design/tokens.ts).
The Tailwind config ([`tailwind.config.ts`](tailwind.config.ts)) and the CSS
layer ([`src/styles/tokens.css`](src/styles/tokens.css)) both derive from it.
The warm-hex gate ([`scripts/check-warm-hex.sh`](scripts/check-warm-hex.sh))
scans all of them plus `docs/design/` on every check.

## Why tokens are pinned

Coding agents drift toward a default house style — cream (`#F4F1EA`-ish)
backgrounds, serif display type, terracotta/amber accents — and generic "don't
use cream" instructions merely shift them to a different fixed warm palette. So
color is pinned to concrete hex tokens and enforced by an automated gate, not
left to per-component judgment.

## Color tokens

### Neutrals — cool gray ramp (blue-leaning; white is pure)

| Token         | Hex       | Role                                    |
| ------------- | --------- | --------------------------------------- |
| `white`       | `#FFFFFF` | Background + surface baseline           |
| `neutral.50`  | `#F8FAFC` | Subtle hover / zebra fill (screen only) |
| `neutral.100` | `#F1F5F9` | Rare inset fill                         |
| `neutral.200` | `#E5E7EB` | Hairline borders (default separator)    |
| `neutral.300` | `#CBD5E1` | Stronger borders, dividers              |
| `neutral.400` | `#94A3B8` | Subtle / disabled text                  |
| `neutral.500` | `#64748B` | Muted / secondary text                  |
| `neutral.600` | `#475569` | Secondary text on white                 |
| `neutral.700` | `#334155` | Emphasis text                           |
| `neutral.800` | `#1E293B` | Headings                                |
| `neutral.900` | `#111827` | Primary near-black text                 |

Every neutral satisfies **blue channel ≥ red channel** — they read cool, never
warm. This invariant is what the warm-hex gate enforces for neutrals.

### Accent — one cool blue (actions & links only)

| Token              | Hex       | Role                             |
| ------------------ | --------- | -------------------------------- |
| `accent`           | `#2563EB` | Primary actions, links           |
| `accent.hover`     | `#1D4ED8` | Hover state                      |
| `accent.foreground`| `#FFFFFF` | Text on accent fills             |
| `accent.subtle`    | `#EFF6FF` | Faint selection fill, screen only|

### Semantic state — meaning only, used sparingly

| Token         | Hex       | Role                                              |
| ------------- | --------- | ------------------------------------------------- |
| `success`     | `#059669` | Confirmed / verified                              |
| `destructive` | `#DC2626` | Destructive actions, high-significance flags      |
| `uncertain`   | `#64748B` | Uncertainty markers — **neutral gray-blue**       |

Uncertainty is first-class (§7.3, §8) and must read **calm, not alarming**: it
uses the neutral gray-blue `uncertain` token, never amber/orange. `destructive`
is the one intentionally warm-hued token; it is allowlisted in the warm-hex gate
because it is semantic red, not surface styling.

## Typography

Clean sans-serif throughout (`--font-sans`): system UI stack, tight and legible.
**No serif display faces, no italic word-accents.** Type scale is a token
(`--text-sm … --text-2xl`) multiplied by `--type-scale` so large-type mode is a
single knob (see below).

## "Crisp" — the separation model

High contrast, sharp hairline rules (`neutral.200`), small radii (2/4/6px),
minimal shadow, and whitespace. Surfaces stay **white and separate with hairline
borders** — never tinted card backgrounds. Shadows are near-invisible
(`shadow-raised`) and are dropped entirely in print.

## Print — a first-class target

The Doctor Sheet is meant to be printed. Print styling is **pure black-on-white
with no tinted fills**:

- Text and rules become `#000000`; all backgrounds go transparent/white.
- Card borders and shadows are removed; tables separate with black hairlines.
- Page margins: `@page { margin: 14mm 16mm; }`.
- No color is required to read the sheet — significance is carried by order,
  weight, and section, not hue.

See [`docs/design/doctor-sheet-mock.html`](docs/design/doctor-sheet-mock.html)
for the reference layout; open it and Print / "Save as PDF" to preview.

## Large-type accessibility mode

A token-level concern from day one. Set `data-type-scale="large"` on `<html>`
to multiply the type scale (`--type-scale: 1.25`). Because every text size is
`calc(base * var(--type-scale))`, the whole UI and the printed sheet scale
consistently without per-component overrides. The mock's "Toggle large-type
mode" button demonstrates it.

## Base components

[`src/components/ui/`](src/components/ui/) provides token-driven primitives —
`Button`, `Card`, `Badge` — that consume **role tokens only** (`bg-surface`,
`text-fg`, `border-border`, `text-accent`, `text-uncertain`), never raw hex.
They are dependency-light so they exist before the Phase 0 scaffold lands
shadcn/ui; call sites stay stable when the scaffold's `cn`/primitives arrive.

## Verifying the palette

```bash
scripts/check-warm-hex.sh   # fails on any warm-tone hex in tokens/components/docs
```

This gate is part of the Phase 1.3 acceptance check and is re-run as a Phase 4
review dimension. The `#FFFFFF` background baseline is asserted in the tokens.

## Non-negotiables

- Pure white `#FFFFFF` background and surfaces; no tinted fills.
- One cool-blue accent; state color only where it carries meaning.
- Uncertainty markers are neutral gray-blue, never alarm colors.
- Zero warm/cream/paper/terracotta/amber tones — enforced by the gate.
- Print is black-on-white; large-type is a single token knob.
