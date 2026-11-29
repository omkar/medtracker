---
schema: gc.build.decomposition.v1
workflow:
  id: mt-g8ym
  formula: build-from-plan
methodology:
  pack: gascity
  name: decomposition-base
producer:
  formula: decomposition-base
  stage: decompose
  attempt: 1
status: approved
trace:
  upstream:
    - path: plans/mvp/plan.md
      hash: sha256:9244795bd43f54cbe1262955f4f98439ccf1f48a725cdee1ff619d33dc7e2692
      ids:
        - "0.1"
        - "0.2"
        - "1.1"
        - "1.2"
        - "1.3"
        - "1.4"
        - "2.1"
        - "2.2"
        - "2.3"
        - "2.4"
        - "3.1"
        - "3.2"
        - "4.0"
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
    - path: plans/mvp/plan-review.md
      hash: sha256:d21d08d9b70d2de186b446ae86fc2a9b728142f4b5716cabe729d4cfc6b2c374
  coverage:
    - id: "0.1"
      status: covered
    - id: "0.2"
      status: covered
    - id: "1.1"
      status: covered
    - id: "1.2"
      status: covered
    - id: "1.3"
      status: covered
    - id: "1.4"
      status: covered
    - id: "2.1"
      status: covered
    - id: "2.2"
      status: covered
    - id: "2.3"
      status: covered
    - id: "2.4"
      status: covered
    - id: "3.1"
      status: covered
    - id: "3.2"
      status: covered
    - id: "4.0"
      status: covered
---

## Summary

This decomposition translates the **approved** implementation plan at `plans/mvp/plan.md` (plan-review verdict: approved, `plans/mvp/plan-review.md`) into a single runnable **implementation convoy** for the `build-from-convoy-base` drain. Methodology: `decomposition-base` (pack `gascity`).

Every one of the 13 delivery task IDs enumerated in the plan (`0.1`, `0.2`, `1.1`-`1.4`, `2.1`-`2.4`, `3.1`, `3.2`, `4.0`) maps 1:1 onto a runnable bead in the convoy `mt-clt`; coverage is complete with no gaps. Phase and lane ordering from the plan is preserved as explicit `blocks` dependencies between beads. The binding constraints (two-mechanism significance model, the proprietary-blend no-inference rule, consumer buckets over raw RxNorm, first-class visible uncertainty, every-product-on-the-sheet, full offline/fixture operation, and the §7.3 pure-white/cool/zero-warm palette) are carried into the relevant beads' descriptions and acceptance criteria.

The Phase 0 **toolchain** preconditions (`gc >= 1.3.3`, `bd >= 1.0.4`, never `1.0.5`) are deliberately **not** emitted as beads: per the plan and plan-review they are out-of-band operator concerns, not implementation units. See *Skipped & Out-of-Scope Work*.

## Selected Downstream Formulas

Inherited from the `build-from-plan` workflow variables on root `mt-g8ym`:

| Stage | Formula | Notes |
|---|---|---|
| Implementation drain | `build-from-convoy-base` (`implement`) | Drains `gc.input_convoy_id` with drain policy `separate`. |
| Per-item work | `do-work-item` | Routes each convoy member to `gc.implementation-worker`. |
| Code review | `review` | Post-implementation review suffix. |
| Review fix loop | `fix-loop-base` | Remediation loop feeding the release gate. |

Bead `4.0` additionally stands up the Phase-4 `gc converge` release gate described in the plan (§11 / §10.2); it is a runnable implementation unit, not a workflow-control bead.

## Implementation Convoy

- **Convoy bead:** `mt-clt` (`medtracker-mvp-impl`, type `convoy`).
- **Root workflow bead:** `mt-g8ym` (recorded as `gc.input_convoy_id=mt-clt` and `gc.build.implementation_convoy_id=mt-clt`).
- **Members:** 13 runnable beads (below), each linked to the convoy via a `tracks` dependency and carrying per-item traceability metadata (`gc.trace.plan_id`, `gc.trace.plan_path`, `gc.trace.requirements_path`, `gc.trace.decomposition_path`).
- **Distinct from launch/control convoys:** this is **not** the original launch convoy `mt-b0k` nor any workflow-control convoy; it holds only runnable implementation beads created by this decomposition.

Ready order (topological): `0.1` first; then `0.2` and the Phase-1 lanes; Phase 2 after its Phase-1 inputs; Phase 3 after the sheet (`2.4`); `4.0` release gate last.

## Work Items

| Plan ID | Bead ID | Title | Depends On (plan IDs) |
|---|---|---|---|
| 0.1 | `mt-p0y` | Scaffold Next.js app skeleton (TS strict, Tailwind 4, shadcn/ui, Drizzle, CI) | — |
| 0.2 | `mt-vh2` | Provision cloud infra (Vercel + Neon Postgres + R2 medtracker-data) | 0.1 |
| 1.1 | `mt-426` | Zod schemas, enums, and synthetic fixtures with blend invariants | 0.1 |
| 1.2 | `mt-63c` | Substance registry + section placement / tier engine (two pure mechanisms) | 1.1 |
| 1.3 | `mt-80z` | Design system: pinned cool palette tokens, print target, base components | 0.1 |
| 1.4 | `mt-71t` | Drizzle DB schema + localStorage/server hybrid persistence + Better Auth | 1.1 |
| 2.1 | `mt-48b` | Normalization / autocomplete + add flow + confirmation + regimen step | 1.1, 1.3 |
| 2.2 | `mt-fvw` | Regimen-weighted daily totals engine with honesty rules | 1.1, 1.2 |
| 2.3 | `mt-u06` | Home / list screen (tier-grouped, desktop two-region + mobile pull-up) | 2.1, 1.2, 1.3 |
| 2.4 | `mt-kgy` | Doctor Sheet: screen + print CSS + snapshot storage + large-print variant | 2.2, 2.1, 1.3 |
| 3.1 | `mt-3wv` | LabelExtractor interface + Claude client + fixture mode + validation rules 1-5 | 1.1, 2.4 |
| 3.2 | `mt-dl8` | Extraction review UI with hierarchical blend view | 3.1, 2.4 |
| 4.0 | `mt-ajw` | Release gate: bounded convergence loop + full green gate | 0.2, 2.3, 2.4, 3.1, 3.2 |

### 0.1 — Phase 0 — Scaffold (bead `mt-p0y`)

Next.js App-Router app (TS strict) + Tailwind 4 + shadcn/ui + Drizzle wiring + CI + .env.example, layout per §7.1.

- **Traceability:** plan task `0.1` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 0).
- **Depends on:** none
- **Expected files/assets:** `package.json`; `next.config.ts`; `tsconfig.json (strict)`; `tailwind.config.ts`; `drizzle.config.ts`; `.env.example`; `.github/workflows/ci.yml`; `CLAUDE.md`
- **Verification:** `pnpm dev`; `pnpm typecheck && pnpm lint && pnpm build`

### 0.2 — Phase 0 — Cloud provisioning (bead `mt-vh2`)

Scripted Vercel + Neon Postgres + Cloudflare R2 provisioning (TractRecord bootstrap pattern).

- **Traceability:** plan task `0.2` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 0).
- **Depends on:** `0.1`
- **Expected files/assets:** `scripts/bootstrap-cloud.sh`
- **Verification:** `scripts/bootstrap-cloud.sh (idempotent)`

### 1.1 — Phase 1 — Schemas + fixtures (bead `mt-426`)

All §6 Zod schemas/enums (single source of truth) with blend refinements (rules 1-2); synthetic PHI-free fixtures.

- **Traceability:** plan task `1.1` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 1).
- **Depends on:** `0.1`
- **Expected files/assets:** `src/lib/schemas/`; `src/lib/fixtures/`
- **Verification:** `pnpm test src/lib/schemas`

### 1.2 — Phase 1 — Registry + section/tier engine (bead `mt-63c`)

§4.1 placement + §4.2 tiers as two pure mechanisms; seeded registry (§4.3).

- **Traceability:** plan task `1.2` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 1).
- **Depends on:** `1.1`
- **Expected files/assets:** `src/lib/registry/`; `src/lib/tiers/`
- **Verification:** `pnpm test src/lib/registry src/lib/tiers`

### 1.3 — Phase 1 — Design system (bead `mt-80z`)

Pinned cool tokens (§7.3): #FFFFFF bg, cool neutrals, one cool-blue accent, print-first, zero warm tones.

- **Traceability:** plan task `1.3` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 1).
- **Depends on:** `0.1`
- **Expected files/assets:** `DESIGN.md`; `docs/design/`; `.impeccable.md`; `src/components/ui/`; `tailwind.config.ts`
- **Verification:** `warm-hex grep gate`; `pnpm build`

### 1.4 — Phase 1 — DB + persistence (bead `mt-71t`)

Drizzle tables from §6 (person from day 1); localStorage/server hybrid; Better Auth (Google + Resend magic links).

- **Traceability:** plan task `1.4` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 1).
- **Depends on:** `1.1`
- **Expected files/assets:** `src/db/`; `src/lib/auth/`; `drizzle/`
- **Verification:** `pnpm test src/db`; `pnpm drizzle-kit generate`

### 2.1 — Phase 2 — Normalization / add flow (bead `mt-48b`)

Consumer-bucket normalization (§5.1) + add flow + confirmation + skippable regimen step.

- **Traceability:** plan task `2.1` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 2).
- **Depends on:** `1.1`, `1.3`
- **Expected files/assets:** `src/lib/normalize/`; `src/app/(add)/`; `src/components/add/`
- **Verification:** `pnpm test:e2e add-flow`

### 2.2 — Phase 2 — Totals engine (bead `mt-fvw`)

Regimen-weighted daily totals (§5.3) with honesty rules; blends never estimated.

- **Traceability:** plan task `2.2` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 2).
- **Depends on:** `1.1`, `1.2`
- **Expected files/assets:** `src/lib/totals/`
- **Verification:** `pnpm test src/lib/totals`

### 2.3 — Phase 2 — Home / list screen (bead `mt-u06`)

Tier-grouped list; desktop two-region + mobile pull-up dual layout.

- **Traceability:** plan task `2.3` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 2).
- **Depends on:** `2.1`, `1.2`, `1.3`
- **Expected files/assets:** `src/app/(home)/`; `src/components/list/`
- **Verification:** `pnpm test:e2e list`

### 2.4 — Phase 2 — Doctor Sheet (bead `mt-kgy`)

Hero sheet: screen + print CSS + snapshot storage + large-print; sections 1-3 fit page 1.

- **Traceability:** plan task `2.4` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 2).
- **Depends on:** `2.2`, `2.1`, `1.3`
- **Expected files/assets:** `src/app/(sheet)/`; `src/components/sheet/`; `src/lib/sheet/`
- **Verification:** `pnpm test:e2e sheet-print`; `pnpm test src/lib/sheet`

### 3.1 — Phase 3 — LabelExtractor + Claude client (bead `mt-3wv`)

LabelExtractor interface + Claude client + deterministic fixture mode; validation rules 1-5; runs with no API key.

- **Traceability:** plan task `3.1` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 3).
- **Depends on:** `1.1`, `2.4`
- **Expected files/assets:** `src/lib/extraction/`
- **Verification:** `ANTHROPIC_API_KEY= pnpm test src/lib/extraction`

### 3.2 — Phase 3 — Extraction review UI (bead `mt-dl8`)

Hierarchical blend review UI (parent totals, child rows 'amount not listed individually', confidence + provenance).

- **Traceability:** plan task `3.2` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 3).
- **Depends on:** `3.1`, `2.4`
- **Expected files/assets:** `src/app/(extract)/`; `src/components/extract/`
- **Verification:** `pnpm test:e2e extract-review`

### 4.0 — Phase 4 — Release gate (bead `mt-ajw`)

Bounded convergence loop (gc converge) + full green gate; plan-authored ID for the §11 prose phase.

- **Traceability:** plan task `4.0` (`plans/mvp/plan.md`) -> requirements `docs/PLAN.md` (Phase 4).
- **Depends on:** `0.2`, `2.3`, `2.4`, `3.1`, `3.2`
- **Expected files/assets:** `.gc/ converge loop config`
- **Verification:** `gc converge test-gate (dry-run)`; `pnpm test && pnpm lint && pnpm typecheck && pnpm test:e2e`

## Skipped & Out-of-Scope Work

Deliberately **not** emitted as beads (rationale recorded so downstream does not mistake absence for oversight):

- **Toolchain preconditions** (`gc >= 1.3.3`, `bd >= 1.0.4`, never `1.0.5`): out-of-band operator/environment concerns per the plan Assumptions and the plan-review, not implementation units.
- **MVP non-goals** (plan Non-Goals / `docs/PLAN.md §9`): adherence logging & reminders; interaction-check UI beyond the sheet's neutral seed flags; share links and server-side PDF generation; native camera-PWA polish; multi-profile management UI (the `person` entity still ships in schema `1.4`); live RxNorm/DSLD/openFDA data sources; any second backend service. These are post-MVP and out of this convoy.
- **Final product name:** a protected owner decision (`docs/PLAN.md §9`); the app stays `medtracker`. The decomposition does not resolve it.

## Blocked Work

No work items are **blocked** at decomposition time. All 13 plan IDs are covered by runnable beads whose only gating is the intra-convoy dependency graph above (ordinary readiness, not an external blocker). One infra note carried from the plan-review, non-blocking: `.gc/scripts` is absent in-repo, which Phase 0.1 (`mt-p0y`) establishes; it does not block decomposition or convoy creation.

## Traceability & Coverage

Upstream artifacts (hashes recomputed and matching the recorded provenance):

- Plan: `plans/mvp/plan.md` @ `sha256:9244795bd43f54cbe1262955f4f98439ccf1f48a725cdee1ff619d33dc7e2692` (13 delivery IDs).
- Requirements: `docs/PLAN.md` @ `sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947`.
- Plan-review: `plans/mvp/plan-review.md` @ `sha256:d21d08d9b70d2de186b446ae86fc2a9b728142f4b5716cabe729d4cfc6b2c374` (verdict: approved).

Coverage matrix (every upstream plan ID accounted for):

| ID | Status |
|---|---|
| 0.1 | covered |
| 0.2 | covered |
| 1.1 | covered |
| 1.2 | covered |
| 1.3 | covered |
| 1.4 | covered |
| 2.1 | covered |
| 2.2 | covered |
| 2.3 | covered |
| 2.4 | covered |
| 3.1 | covered |
| 3.2 | covered |
| 4.0 | covered |

