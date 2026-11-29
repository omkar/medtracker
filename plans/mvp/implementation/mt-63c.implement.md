---
schema: gc.build.implementation-summary.v1
workflow:
  id: mt-epzu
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
    - path: beads/mt-63c
      hash: bead:mt-63c
      ids:
        - REQ-1.2-placement
        - REQ-1.2-tiers
        - REQ-1.2-registry
        - REQ-1.2-centrum
        - REQ-1.2-worked-example
        - REQ-1.2-b12
        - REQ-1.2-determinism
    - path: docs/PLAN.md
      hash: git:dc1b09f7257f6f1d358f27e9721ff3d48d21437c
    - path: worktrees/mt-63c/src/lib/tiers/placement.ts
      hash: git:ac77ab9f90b11a1d7af40119e88dff3894424cf7
    - path: worktrees/mt-63c/src/lib/tiers/tiers.ts
      hash: git:ac77ab9f90b11a1d7af40119e88dff3894424cf7
    - path: worktrees/mt-63c/src/lib/registry/data.ts
      hash: git:ac77ab9f90b11a1d7af40119e88dff3894424cf7
  coverage:
    - id: REQ-1.2-placement
      status: covered
    - id: REQ-1.2-tiers
      status: covered
    - id: REQ-1.2-registry
      status: covered
    - id: REQ-1.2-centrum
      status: covered
    - id: REQ-1.2-worked-example
      status: covered
    - id: REQ-1.2-b12
      status: covered
    - id: REQ-1.2-determinism
      status: covered
---

## Summary

Implemented plan task **1.2 — Substance registry + section-placement / tier
engine** for the source-anchor bead `mt-63c`, in worktree `worktrees/mt-63c`
(base `7d324e1`, the 1.1 schemas lane). The two significance mechanisms from
docs/PLAN.md §4 ship as **separate pure functions**: §4.1 product placement
(`src/lib/tiers/placement.ts`) and §4.2 substance tiering (`src/lib/tiers/tiers.ts`),
backed by a curated in-repo substance registry (§4.3, `src/lib/registry/`) and a
unit-reconciliation helper (`src/lib/tiers/units.ts`) for the UL comparison.
Placement decides which sheet section a product's row appears in and never
demotes a product; tiering decides how a substance is *presented* in the
aggregate views (presentation weight, not a risk score). The work was already
committed as `ac77ab9`; this do-work/implement step verified it end-to-end from
inside the worktree and produced this summary artifact.

## Intended Behavior

- **§4.1 placement (pure, deterministic).** Rx → Section 1. Everything else →
  Section 2, ordered OTC drug actives → standalone supplements/botanicals →
  multivitamins/multis (registry used only to recognize a multi). No product is
  ever demoted — every product gets exactly one Section 1 or Section 2 row; the
  `minor` tier applies to *ingredients*, never to a product's placement.
- **§4.2 tiering (pure, ordered rules 1–7, first match wins).** Presentation
  weight over (product kind, label section, matched registry entry,
  regimen-weighted daily total). UL-based promotion elevates a nutrient only
  when its computed daily total is reconcilable and reaches the registry UL;
  unmatched active-section substances → `notable` + unverified, unmatched
  other-section → `minor`. Uncertainty is elevated or preserved, never buried.
- **§4.3 registry.** Curated seed (~235 entries) indexed case/whitespace-
  insensitively over normalized name + aliases; duplicate keys throw so tiering
  stays deterministic. User data never mutates the registry.
- **Unit reconciliation (§5.3).** Generic metric mass (g↔mg↔mcg) plus
  per-substance factors (e.g. vitamin D 40 IU = 1 mcg) carried on the registry
  entry; unreconcilable units return `null` ("cannot compare") rather than being
  silently coerced.

## Changed Files

All under `worktrees/mt-63c/` (commit `ac77ab9`):

- `src/lib/registry/data.ts` — curated substance-registry seed (~235 entries).
- `src/lib/registry/index.ts` — registry index + normalized lookup.
- `src/lib/registry/registry.test.ts` — registry seed/lookup tests.
- `src/lib/tiers/placement.ts` — §4.1 placement mechanism (pure).
- `src/lib/tiers/tiers.ts` — §4.2 tier mechanism (pure, ordered rules 1–7).
- `src/lib/tiers/units.ts` — unit reconciliation for the UL comparison.
- `src/lib/tiers/index.ts` — public exports for the tier lane.
- `src/lib/tiers/placement.test.ts` — placement rule + ordering tests.
- `src/lib/tiers/tiers.test.ts` — tier rules, worked example, determinism tests.

## Verification

Run from inside `worktrees/mt-63c` (offline, no API keys):

- First verification command (bead's stated check):
  `pnpm test src/lib/registry src/lib/tiers` → **PASS** (3 files, 37 tests) —
  covers §4.1 placement, §4.2 rules 1–7, Centrum Silver section+tier map, the
  §4.2 D3-2000 worked example, B12-1000 never-elevates, and tier determinism.
- Final proof command: `pnpm test` (full lane) → **PASS** (63 tests);
  `pnpm typecheck` (`tsc --noEmit`) → **PASS** (clean).

## Remaining Risks

- The §4.2 UL promotion depends on a regimen-weighted daily total supplied by
  the totals engine (mt-fvw, task 2.2); tiering here treats an unknown/
  unreconcilable total as "no promotion" so it stays honest until that engine is
  wired at the call site.
- Registry coverage is the MVP curated seed (~235 entries), not exhaustive; the
  §7.4 external-source roadmap (RxNorm/DSLD) extends it later behind the same
  lookup interface.
- Placement/tiering are unit-pure and integrated at the sheet/list call sites in
  Phase 2; this lane does not exercise the end-to-end sheet render.

## Coverage

| ID | Status |
| --- | --- |
| REQ-1.2-placement | covered |
| REQ-1.2-tiers | covered |
| REQ-1.2-registry | covered |
| REQ-1.2-centrum | covered |
| REQ-1.2-worked-example | covered |
| REQ-1.2-b12 | covered |
| REQ-1.2-determinism | covered |
