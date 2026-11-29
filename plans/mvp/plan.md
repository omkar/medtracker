---
schema: gc.build.plan.v1
workflow:
  id: mt-g8ym
  formula: build-from-plan
methodology:
  pack: gascity
  name: build-from-plan
producer:
  formula: planning-base
  stage: plan
  attempt: 1
status: approved
trace:
  upstream:
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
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

medtracker is a consumer web app that tracks prescriptions, OTC meds, and complex
supplements and produces a clinician-ready, significance-ordered **Doctor Sheet** that
stays legible for households taking 15–25 products. The MVP is a medication-reconciliation
list plus the printable Doctor Sheet — no adherence logging and no reminders.

This plan turns the authoritative [`docs/PLAN.md`](../../docs/PLAN.md) into an ordered,
bead-sized implementation sequence. It preserves the binding constraints verbatim: the
two-mechanism significance model (product placement in §4.1 is separate from substance
tiers in §4.2, both pure functions), the proprietary-blend rule (never infer a child
amount), consumer buckets in the UI rather than raw RxNorm, first-class visible
uncertainty, "every product appears on the sheet — only ingredients can be fine print",
full offline/fixture operation with no API keys, and the §7.3 palette directive (pure
white, cool neutrals, one cool-blue accent, zero warm tones anywhere).

The work is decomposed into five phases matching `docs/PLAN.md §11`. Phase 0 scaffolds the
rig and cloud infra. Phase 1 lands the four foundation lanes (schemas/fixtures, the
registry + tier/section engine, the design system, and DB persistence). Phase 2 is the MVP
core — normalization/add flow, the totals engine, the list screen, and the Doctor Sheet
itself. Phase 3 adds Claude label extraction behind the `LabelExtractor` interface (fixture
mode default). Phase 4 is a bounded release-gate convergence loop. Every phase's beads cite
their `docs/PLAN.md §11` task ID and close only when their acceptance checks pass; each
§12 acceptance criterion maps onto a Phase-2/3 deliverable.

## Current System

The rig is effectively greenfield. The repository currently contains:

- `docs/PLAN.md` — the authoritative, durable product & build plan (this artifact's sole
  upstream). `CLAUDE.md` is a thin pointer to it.
- Gas City (`gc`) + Beads (`bd`) work-tracking scaffolding under `.gc/` and `.beads/`, plus
  this `build-from-plan` workflow that produced the present plan.
- No application source yet: no `src/`, no Next.js app, no Drizzle schema, no design tokens,
  no fixtures, no tests.

Consequences that shape the plan:

- **No app skeleton exists**, so Phase 0.1 (Next.js + TypeScript strict + Tailwind 4 +
  shadcn/ui + Drizzle + CI) is a hard prerequisite for every later lane.
- **No cloud infra is provisioned.** Vercel, Neon Postgres, and the Cloudflare R2
  `medtracker-data` bucket must be stood up (Phase 0.2); the `gh`/`vercel`/`neon`/`wrangler`
  CLIs are already installed and authenticated per §10.0, so this is scriptable.
- **Toolchain caveats from §10.0 are binding:** upgrade `gc` to ≥1.3.3 before scaffolding,
  and do not run `bd init` until `bd` is on 1.0.4+ (1.0.5 is the withdrawn corrupting
  release). These are gating preconditions, not implementation tasks.
- The precedent codebases named throughout `docs/PLAN.md` (calculated-path, TractRecord)
  are external references for patterns (dual-layout, R2 adapter, analytics allowlist), not
  in-repo code to modify.

## Proposed Implementation

Phases are sequential where noted and parallel where the plan allows; each item is one bead
citing its `docs/PLAN.md §11` ID, closed on its acceptance checks (AC). Convoys group a
phase (§10.2). The palette directive (§7.3) and safety/privacy constraints (§8) apply to
every UI/print/fixture bead, not just the design lane.

### Phase 0 — Rig & scaffold (sequential, single agent)

- **0.1 Scaffold.** Create the Next.js App-Router app (TS `strict`), Tailwind 4 +
  shadcn/ui, Drizzle wiring, CI (typecheck/lint/build), and `.env.example`. Repo layout per
  §7.1. **AC:** `pnpm dev` runs; typecheck/lint/build pass; `CLAUDE.md → docs/PLAN.md`.
- **0.2 Cloud provisioning.** Script Vercel + Neon + R2 setup (bootstrap-script pattern from
  TractRecord). **AC:** a preview deploy with a migrated DB; the `medtracker-data` R2 bucket
  exists. Blocked by 0.1.

### Phase 1 — Foundations (parallel lanes after 0.1)

- **1.1 Schemas + enums + fixtures** (`src/lib/schemas`). All §6 entities and enums as Zod
  schemas (single source of truth, shared client/server). The blend invariants (rules 1–2)
  are enforced as schema-level refinements — a blend child with a non-null amount and no
  source evidence is rejected; blend children are `included_in_parent_total_not_declared`
  with null amounts. Fixtures: metformin standard/ER/unknown, Centrum Silver (full label),
  a proprietary blend, tirzepatide, fish oil — all synthetic, **no PHI** (§8). **AC:** unit
  tests green; blend invariants enforced in refinements.
- **1.2 Substance registry + section/tier engine** (`src/lib/registry`, `src/lib/tiers`).
  The two pure mechanisms: §4.1 product placement (Rx → Section 1; else Section 2 ordered
  OTC-actives → standalone supplements → multis; **no product is ever demoted**) and §4.2
  substance tiers (ordered rules 1–7, first match wins; UL-based promotion; unmatched-active
  → `notable`+`unverified`, unmatched-other → `minor`). Seed registry (§4.3, ~150–250
  entries). **AC:** §4.1 placement and §4.2 rules 1–7 each covered by tests; Centrum Silver
  fixture yields the expected section + tier map; the §4.2 worked example passes (standalone
  D3-2000 gets a Section 2 product row while the vitamin D substance stays `routine` at a
  3,000 IU total and elevates when a third source crosses the UL); B12-1000 never elevates.
- **1.3 Design system** (`DESIGN.md`, tokens, `.impeccable.md`, base components). Pins
  **concrete tokens** within the §7.3 directive: pure-white `#FFFFFF` background, cool-gray
  hairline borders, near-black text, one cool-blue accent, semantic-only state color, clean
  sans-serif, print as a first-class target (black-on-white, no tinted fills), large-type
  mode as a token-level concern. **AC:** token'd Tailwind config with the `#FFFFFF` baseline
  and **zero warm-tone tokens** (a grep for warm-hue hex values in the token file is part of
  the check); sample sheet mock in `docs/design/`.
- **1.4 DB schema + persistence** (`src/db/`). Drizzle tables from §6; localStorage↔server
  hybrid (signed-out → localStorage, signed-in → server autosave); Better Auth with Google
  OAuth + Resend magic links (resolved decision 1). **AC:** migrations committed; a
  round-trip persistence test.

### Phase 2 — List, add, and the Doctor Sheet (MVP core; after 1.x)

- **2.1 Normalization / autocomplete** (`src/lib/normalize` + add-flow UI + confirmation
  sheet + regimen step). Consumer buckets only (§5.1): `metformin 500` shows exactly the
  four buckets; brand aliases surface only when the query contains them; unknown release ⇒
  `release_bucket: "unknown"` + needs-choice flag; the regimen step is one compact,
  skippable row that preserves uncertainty rather than blocking. **AC:** the four metformin
  behaviors from §5.1 as e2e tests; the `glucophage` alias test; the unknown-release
  question flow.
- **2.2 Totals engine** (`src/lib/totals`). Regimen-weighted daily totals across products
  (§5.3), honesty rules binding: sum only `declared_exact` amounts with registry-convertible
  units; never combine ambiguous form-dependent units (retinol vs. beta-carotene → side-by-
  side subtotals); blend/`not_declared` members are never estimated and render as
  `"≥ X + unquantified"`; multi-source markers; neutral above-UL flag with the reference
  value. **AC:** the multi-product vitamin D sum; blend "≥ X + unquantified" rendering; the
  units-not-combined case; the UL flag with citation text.
- **2.3 Home / list screen** (tier-grouped; desktop two-region + mobile pull-up dual
  layout). **AC:** an e2e add→list flow.
- **2.4 Doctor Sheet** — screen + print CSS + snapshot storage + large-print variant (§5.4).
  Sections ordered 1 (Rx) → 2 (OTC/supplements) → 3 (notable ingredients & daily totals) →
  4 (full detail / fine print). The scaling promise: sections 1–3 always fit page 1;
  fine print flows to page 2/back. Every sheet renders from a stored `sheet_snapshot` and is
  reproducible after the list changes (validation rule 10). **AC:** an 18-product fixture
  household prints with sections 1–3 complete on page 1 and fine print on page 2/back; a
  6-product household fits one page entirely; sections ordered per §5.4; the snapshot
  reproducibility test.

### Phase 3 — Camera extraction (after 2.x proves the sheet)

- **3.1 `LabelExtractor` interface + Claude client + fixture mode + validation rules 1–5**
  (`src/lib/extraction`). Anthropic TS SDK: base64 image block + `messages.parse()` with the
  Zod extraction schema; model via `ANTHROPIC_MODEL_EXTRACTION` (default `claude-opus-4-8`).
  Deterministic fixtures when `ANTHROPIC_API_KEY` is absent. Extraction is perception only;
  images processed transiently (§8). **AC:** all §6 validation tests green with **no**
  `ANTHROPIC_API_KEY` set.
- **3.2 Extraction review UI** — hierarchical blend view (parent totals; child rows "amount
  not listed individually"; per-row confidence + editable provenance). **AC:** the Centrum
  fixture flows photo → review → list → sheet in an e2e test.

### Phase 4 — Hardening & release gate (convergence loop, §10.2)

- **4.0 Release gate.** A bounded convergence loop: root bead + review/fix formula
  (`code-review-base` or `mol-review-quorum` feeding a `fix-loop-base`-style remediation) +
  a gate, via `gc converge create` with bounded `max-iterations`. Per-iteration review
  dimensions: blend hallucinations, release-profile assumptions, PHI leakage, misleading
  clinical language, a11y, print fidelity at 18 products, schema drift; findings become
  defect beads inside the loop. **Gate:** `pnpm test` + lint + typecheck + Playwright green
  **and** a clean review pass (`gc converge test-gate` dry-run). `gc converge approve` is the
  human release decision; README/docs reconciliation lands before approval.

### Cross-cutting invariants (apply to every bead)

- Proprietary-blend children never receive inferred amounts (rules 1–2, §6).
- Consumer buckets in the UI, never raw RxNorm strings (§5.1).
- Uncertainty is visible and first-class; "Not sure" is always a valid path.
- Every product appears on the sheet; only *ingredients* can be fine print (§5.4).
- Everything runs with no API keys via fixtures (§7 extraction, §12.5).
- White, crisp, cool design — no warm tones anywhere, screen or print (§7.3).
- Tracker and export tool, never diagnosis; neutral clinician-verification language; no PHI
  in fixtures (§8).

## Non-Goals

Explicitly out of the MVP (from `docs/PLAN.md §9`, deliberate deferrals — **not** absent by
oversight):

- Adherence logging / dose check-offs and reminders/notifications.
- Interaction-check UI beyond the sheet's neutral seed-data flags (curated
  `interaction_rule` table only; no graph DB; Apache AGE explicitly dropped).
- Share links (paper is the MVP sharing mechanism) and server-side PDF file generation
  (print CSS first; PDF later).
- Native camera-PWA polish (file upload is acceptable for MVP).
- Multi-profile management UI (the `person` entity ships in the schema from day 1, but
  multi-profile ships after MVP).
- RxNorm / NIH DSLD / openFDA live data sources — behind the existing interfaces, post-MVP;
  MVP uses in-repo curated seeds (~50 medications + the §4.3 registry).
- Any second backend language/service (no FastAPI split, no monorepo) — one Next.js app.

Open item the build must not resolve unilaterally (`docs/PLAN.md §9`): the **final product
name** — the app stays "medtracker" until the owner chooses one pre-launch.

## Verification

- **Layered automated tests (§7 Testing).** Vitest for the pure units — tier assignment
  (§4.2), section placement (§4.1), totals (§5.3), bucket/alias search (§5.1), and the §6
  validation rules — with the §7.4 fixtures. Playwright for e2e flows including the print
  view. All of it runs with **no `ANTHROPIC_API_KEY`** via fixture mode (§12.5).
- **Per-bead acceptance checks are the close gate.** No bead closes until its stated AC
  passes; commands and results are recorded in completion notes (§10.3). The §12 "Dad test"
  criteria are the end-to-end targets and map onto Phase-2/3 deliverables: 12.1↔2.1,
  12.2↔1.1/2.4, 12.3↔2.1, 12.4↔1.2/2.2/2.4, 12.5↔3.1, 12.6↔2.3/2.4 (perf budget §7.2),
  12.7↔4.0.
- **Determinism checks.** Tier assignment is a pure function (rule 9: same inputs → same
  tier), and a sheet snapshot must render identically after registry updates (rule 10) —
  both are fixture-backed regression tests.
- **Palette enforcement (§7.3).** A grep for warm-hue hex values in the token file is part
  of the 1.3 check and is re-run as a Phase-4 review dimension; the `#FFFFFF` background
  baseline is asserted.
- **Safety/privacy verification (§8).** Fixtures are asserted PHI-free; extraction scrubbing
  of patient identifiers is unit-tested; PHI-leakage and misleading-clinical-language are
  standing Phase-4 review dimensions.
- **Performance budget (§7.2).** Autocomplete < 100 ms after first load; sheet/list render
  from local state with no spinners; validated in the Phase-4 gate alongside print fidelity
  at 18 products.
- **Release gate (§11 Phase 4).** `pnpm test` + lint + typecheck + Playwright green **and** a
  clean review pass, dry-run via `gc converge test-gate`; `gc converge approve` is the human
  decision.

## Assumptions

- The §10.0 toolchain preconditions are satisfied out-of-band before implementation begins:
  `gc` ≥ 1.3.3 and `bd` ≥ 1.0.4 (never 1.0.5). These gate scaffolding but are not themselves
  plan beads.
- The `gh`, `vercel`, `neon`, and `wrangler` CLIs are installed and authenticated on the dev
  machine (§0.2), making cloud provisioning scriptable end-to-end.
- Package manager is `pnpm` (acceptance checks reference `pnpm dev` / `pnpm test`).
- The MVP registry seed (~150–250 entries) and ~50-medication bucket dataset are authored
  in-repo as curated seed data; bulk datasets live in R2, not the repo (§7.4).
- Precedent repos (calculated-path, TractRecord) are pattern references only; no code is
  imported wholesale.

## Risks

- **Blend-amount hallucination** (proprietary blends): the highest-stakes correctness risk.
  Mitigated by schema-level refinements (rules 1–2), fixture tests, and a standing Phase-4
  review dimension. A regression here is release-blocking.
- **Palette drift toward warm house-style** (`docs/PLAN.md §7.3` names this as a known model
  failure mode). Mitigated by pinned concrete tokens + a warm-hex grep gate re-run in
  Phase 4; agents must use the tokens, never substitute a palette.
- **Print fidelity at scale** (sections 1–3 on page 1 for an 18-product household while
  holding a legibility floor). Mitigated by the 18-product fixture print test and the
  step-down type/row-height strategy (§5.4); the large-print variant paginates instead.
- **Unit-conversion ambiguity in totals** (form-dependent nutrients like vitamin A). Mitigated
  by the honesty rule to show side-by-side subtotals rather than combine (§5.3), tested via
  the units-not-combined case.
- **Snapshot reproducibility** across registry updates (rule 10). Mitigated by generating
  every sheet from a frozen `sheet_snapshot` and a dedicated reproducibility test.
- **PHI leakage via extraction** (Phase 3). Mitigated by transient image handling, identifier
  scrubbing (§8), and a Phase-4 PHI-leakage review dimension; fixtures stay synthetic.
- **Auth/persistence hybrid edges** (localStorage → server merge on sign-in). Mitigated by
  the round-trip persistence test (1.4); complex conflict-resolution is deferred with MVP
  kept to autosave.

## Traceability & Coverage

Sole upstream: `docs/PLAN.md` @
`sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947`. Every `§11`
delivery task ID is carried into a plan section above; `4.0` is this plan's ID for the §11
"Phase 4 — Hardening & release gate" convergence loop (the plan text gives it a stable ID
since §11 states the phase in prose rather than as a numbered task).

| ID  | Status  | Plan section |
|-----|---------|--------------|
| 0.1 | covered | Phase 0 — 0.1 Scaffold |
| 0.2 | covered | Phase 0 — 0.2 Cloud provisioning |
| 1.1 | covered | Phase 1 — 1.1 Schemas + enums + fixtures |
| 1.2 | covered | Phase 1 — 1.2 Substance registry + section/tier engine |
| 1.3 | covered | Phase 1 — 1.3 Design system |
| 1.4 | covered | Phase 1 — 1.4 DB schema + persistence |
| 2.1 | covered | Phase 2 — 2.1 Normalization / autocomplete |
| 2.2 | covered | Phase 2 — 2.2 Totals engine |
| 2.3 | covered | Phase 2 — 2.3 Home / list screen |
| 2.4 | covered | Phase 2 — 2.4 Doctor Sheet |
| 3.1 | covered | Phase 3 — 3.1 LabelExtractor + Claude client + fixtures |
| 3.2 | covered | Phase 3 — 3.2 Extraction review UI |
| 4.0 | covered | Phase 4 — 4.0 Release gate |
