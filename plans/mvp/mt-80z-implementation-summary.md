---
schema: gc.build.implementation-summary.v1
workflow:
  id: mt-9tyy
  formula: do-work
methodology:
  pack: gascity
  name: build-basic
producer:
  formula: do-work
  stage: implement
  attempt: 1
status: approved
trace:
  upstream:
    - path: beads/mt-80z
      hash: bead:mt-80z
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
  coverage:
    - id: REQ-1.3-a
      status: covered
    - id: REQ-1.3-b
      status: covered
    - id: REQ-1.3-c
      status: covered
    - id: REQ-1.3-d
      status: covered
    - id: REQ-1.3-e
      status: covered
    - id: REQ-1.3-f
      status: covered
---

# Implementation Summary — 1.3 Design system (bead mt-80z)

## Summary

Materialized the `docs/PLAN.md` §7.3 palette directive as concrete, automatically
gated design tokens for medtracker. Color now has a single canonical source
(`src/lib/design/tokens.ts`) consumed by a token'd Tailwind config and a CSS
`@theme` layer; a warm-hex grep gate fails the build on any cream/amber/terracotta
drift. Print (black-on-white, no tinted fills) and large-type mode are token-level
concerns from day one. Base UI primitives, a binding `DESIGN.md`, an `.impeccable.md`
quality bar, and a synthetic (no-PHI) Doctor Sheet mock round out the system.

Work was done in the owned worktree for source anchor `mt-80z`
(`worktrees/mt-80z`) and committed there (`ec39a28`). The Phase 0 scaffold (task
0.1) is not present in this drain base, so `pnpm build` is deferred; the primary
gate for this task — the warm-hex check — runs green and is proven non-trivial by a
negative test.

## Intended Behavior

- The palette is cool-only: pure white `#FFFFFF` background/surfaces, a blue-leaning
  cool-gray neutral ramp, one cool-blue accent (`#2563EB`), semantic-only state
  color, and a neutral gray-blue (never amber) uncertainty marker.
- Components read role tokens (`bg-surface`, `text-fg`, `border-border`,
  `text-accent`, `text-uncertain`), never raw hex, so light / print / large-type
  stay in sync.
- `scripts/check-warm-hex.sh` scans tokens, components, and design docs and exits
  non-zero if any warm-tone hex appears (the semantic `destructive` red is the one
  documented allowlist entry). This is the §11 task-1.3 acceptance gate and re-runs
  as a Phase-4 review dimension.
- Print renders black-on-white with hairline black rules, no tinted fills, and
  `@page` margins. Setting `data-type-scale="large"` on `<html>` scales the entire
  type system through one token.

## Changed Files

| File | Change |
| --- | --- |
| `src/lib/design/tokens.ts` | New — canonical cool palette (neutral/accent/state/print/semantic) |
| `src/styles/tokens.css` | New — Tailwind 4 `@theme` + role vars, print + large-type |
| `tailwind.config.ts` | New — token'd theme with `#FFFFFF` baseline, imports tokens.ts |
| `src/components/ui/button.tsx` | New — role-token primary/outline/ghost/destructive button |
| `src/components/ui/card.tsx` | New — white surface, hairline border, no tinted fill |
| `src/components/ui/badge.tsx` | New — tier/uncertainty markers, calm gray-blue |
| `src/components/ui/index.ts` | New — barrel export |
| `src/lib/utils.ts` | New — dependency-free `cn` helper (pre-scaffold) |
| `DESIGN.md` | New — binding design spec (tokens, print, large-type, components) |
| `.impeccable.md` | New — quality bar authored to the cool palette |
| `docs/design/doctor-sheet-mock.html` | New — synthetic (no-PHI) sheet mock, screen + print |
| `scripts/check-warm-hex.sh` | New — warm-hex grep gate wrapper |
| `scripts/check-warm-hex.py` | New — hue/saturation warm-tone detector |

## Verification

First verification command (design gate):

```
$ ./scripts/check-warm-hex.sh
WARM-HEX GATE: PASS (7 file(s) scanned, 0 warm hex)   # exit 0
```

Final proof (gate is non-trivial — flags real warm tones):

```
$ python3 scripts/check-warm-hex.py <cream+amber+terracotta fixture>
WARM-HEX GATE: FAIL
  ... warm hex #F4F1EA
  ... warm hex #F59E0B
  ... warm hex #C56B4A
3 warm-tone hex value(s) found.                        # exit 1
```

Supporting checks: `#FFFFFF` background baseline present in `tailwind.config.ts`,
`src/styles/tokens.css`, and `src/lib/design/tokens.ts`; the Doctor Sheet mock
parses as well-formed HTML (Python `html.parser`, zero unclosed tags).

`pnpm build` was NOT run: the Phase-0 scaffold (task 0.1: `package.json`,
`next.config.ts`, Tailwind runtime) is not present in this drain base, so there is
no buildable app yet. See Remaining Risks.

Coverage:

| ID | Status |
| --- | --- |
| REQ-1.3-a | covered |
| REQ-1.3-b | covered |
| REQ-1.3-c | covered |
| REQ-1.3-d | covered |
| REQ-1.3-e | covered |
| REQ-1.3-f | covered |

REQ map: REQ-1.3-a = token'd Tailwind config with `#FFFFFF` baseline;
REQ-1.3-b = zero warm-tone tokens enforced by the grep gate; REQ-1.3-c = sample
sheet mock in `docs/design/`; REQ-1.3-d = print as a first-class target
(black-on-white, no tinted fills); REQ-1.3-e = large-type mode as a token-level
concern; REQ-1.3-f = base components + `DESIGN.md` + `.impeccable.md`.

## Remaining Risks

- **`pnpm build` deferred (integration risk).** No Next.js scaffold exists in this
  separate-drain base (task 0.1 has not landed here). The tokens/components are
  authored to Tailwind 4 + shadcn conventions but are unverified against a real
  build. When 0.1 integrates, confirm `@config`/`@theme` wiring and that
  `src/lib/utils.ts`'s `cn` is swapped for shadcn's clsx+tailwind-merge version.
- **`@/` path alias** used by components assumes the scaffold's `tsconfig` maps
  `@/*` → `src/*` (standard Next.js). Verify on integration.
- **Warm-hex allowlist** intentionally permits the semantic `destructive` red
  (`#DC2626`). If future semantic colors are added they must be justified and added
  to the allowlist explicitly, not by loosening the hue thresholds.
- **CSS/TS token duplication.** `tokens.css` mirrors `tokens.ts` by hand; the gate
  keeps them warm-free but not necessarily identical. A future codegen step could
  emit the CSS from the TS source to remove drift.
