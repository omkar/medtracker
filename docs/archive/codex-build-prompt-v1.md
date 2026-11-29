# Gas City / Beads / Codex CLI Build Prompt — Med Tracker MVP

You are acting as my Staff-Level AI Architect, Technical Co-Founder, and implementation lead. Build the first working MVP slice of a consumer medication + complex supplement tracker.

## Product context

We are building a highly intuitive consumer web app that tracks prescriptions, OTC meds, and complex dietary supplements. Existing medication trackers are weak at multi-ingredient supplements and confusing for prescription product variants. The core product principle is:

> Consumer simplicity up front, medical precision underneath.

The app should be camera-first, mobile-first, and optimized for near-zero entry. Users can snap a photo of a Supplement Facts, Drug Facts, or Rx label. The AI extracts structured ingredients. The user can confirm/edit quickly. A later backend graph layer maps extracted ingredients to normalized medical concepts and severe interaction rules. The MVP must include enough structure to support this future graph layer without overloading the user.

## Current product decisions to implement

### 1. Do not expose database precision before the user asks for it

For prescription meds, humans should not see five nearly identical RxNorm-style choices when typing something like `metformin 500`.

Bad user-facing autocomplete:

- Metformin hydrochloride 500 MG Oral Tablet
- 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet
- Osmotic 24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet
- Metformin hydrochloride 500 MG Oral Tablet [Glucophage]
- 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet [Glucophage XR]

Good user-facing autocomplete:

- Metformin 500 mg tablet — Standard tablet
- Metformin ER/XR 500 mg tablet — Extended-release tablet
- Metformin oral solution — Liquid
- Not sure which one — Add as unknown release profile and ask later if needed

Brand names such as Glucophage, Glucophage XR, Fortamet, and Glumetza should be aliases, not top-level options, unless the user types the brand or the camera/NDC/imprint reveals it.

### 2. Split medication identity into three layers

Implement this concept in shared schema/types:

```json
{
  "consumer_medication_bucket": {
    "display_name": "Metformin ER/XR 500 mg tablet",
    "simple_name": "Metformin",
    "strength_display": "500 mg",
    "form_display": "tablet",
    "release_display": "extended-release",
    "release_bucket": "extended_release",
    "user_needs_to_choose_release_profile": false,
    "plain_language_hint": "Choose this if your bottle says ER, XR, extended-release, 24HR, OSM, MOD, or similar.",
    "confidence": 0.94
  },
  "clinical_substance": {
    "ingredient": "metformin",
    "precise_ingredient": "metformin hydrochloride",
    "strength": {
      "amount": 500,
      "unit": "mg",
      "basis": "compound_or_salt"
    }
  },
  "exact_drug_product_candidate": {
    "rxnorm_query_candidate": "24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet",
    "rxnorm_cui": null,
    "ndc": null,
    "brand_name": null,
    "release_profile_specific": "extended_release",
    "release_mechanism": "unknown_or_generic_er",
    "normalization_status": "candidate_not_verified",
    "source": "user_selected"
  }
}
```

### 3. Proprietary blend rule is non-negotiable

Never infer individual ingredient quantities inside a proprietary blend. If a label says:

```text
Clear Skin Proprietary Blend — 750 mg
Burdock root, Yellow dock root, Dandelion root, BioCell Collagen®
```

Then the parent blend gets `750 mg`, but every child ingredient gets unknown/null amount with:

```json
"quantity_status": "included_in_parent_total_not_declared"
```

Do not divide 750 mg across the children. Do not guess.

### 4. AI extraction is perception, not clinical interpretation

The Gemini layer extracts label facts only. It does not perform clinical advice, diagnosis, interaction checking, contraindication analysis, or severity scoring. Those belong to backend normalization and graph/rules layers.

### 5. Use Gemini structured output, but support local mocks

The app should be able to run without a Gemini API key. If `GEMINI_API_KEY` is missing, use deterministic mocked extraction fixtures for tests and local demo.

Default model config:

```text
GEMINI_MODEL_DEFAULT=gemini-3.5-flash
GEMINI_MODEL_ESCALATION=gemini-3.1-pro-preview
```

Use structured JSON output with the strict schema. Keep the model names configurable by environment variable.

## Tech stack target

Build or update a monorepo with this shape unless an existing structure already clearly exists:

```text
/apps/web                 Next.js App Router, TypeScript, Tailwind, mobile-first UI
/services/api             Python FastAPI backend
/packages/schemas         Shared JSON Schema + TypeScript types / fixtures
/packages/ui              Shared UI primitives if useful
/docs                     Architecture, graph model, physician export spec, privacy notes
/migrations               PostgreSQL + Apache AGE SQL migration drafts
/tests                    Cross-cutting fixtures if useful
```

Use pragmatic dependency choices. If this is a blank repo, use `pnpm` for JS/TS. Use `pytest` for Python. Add `.env.example`. Never add real API keys.

## Required Gas City / Beads workflow

Use **Gas City for orchestration** and **Beads (`bd`) as the only durable task, dependency, handoff, and project-memory system**. Codex is an execution provider inside that system; it should not create a second competing orchestration layer.

Do not use a Markdown Kanban, `docs/agent-worklog.md`, `TODO.md`, `PLAN.md`, or informal checklist files for work tracking. Do not launch nested Codex subagents when Gas City is managing the fleet. Gas City should fan out ready beads to configured agents or worker pools.

### Session startup contract

At the beginning of every Gas City/Codex session:

1. Run `gc prime` to load the Gas City agent contract.
2. Run `bd prime` to load Beads workflow context and durable project memories.
3. Inspect the work already delivered to the session. If no bead is attached, claim one ready item with `gc hook --claim --json`.
4. Inspect the bead with `bd show <id> --json` before editing files.
5. Run `bd setup codex --check` when appropriate. If Codex integration is missing, run `bd setup codex` once. Do not rerun `bd init` inside an already Gas City-managed rig or overwrite existing generated integration files.
6. Work only on the claimed bead and its declared file scope. Do not opportunistically implement another agent's bead.

If this prompt arrives as the **root orchestration bead**, act as coordinator. If it arrives as a **child implementation bead**, do not decompose the entire project again; execute only that bead.

### Coordinator responsibilities

The coordinator must first inspect existing beads and avoid duplicates. If this MVP graph has not already been materialized, create one root feature/epic bead and the child beads below, with explicit blocking dependencies. Use Beads JSON output for programmatic commands and consult the installed `bd --help` for version-specific flags rather than guessing syntax.

Target roughly **4–6 active workers**, limited by ready work and file isolation. Parallelism is a consequence of the dependency graph, not a requirement to start every lane simultaneously.

Materialize this work graph:

1. **Architecture and extraction-schema foundation** — no dependency
   - Own `packages/schemas` and the core architecture contract.
   - Implement strict JSON Schema, TypeScript/Pydantic-compatible contracts, medication identity layers, release-profile uncertainty, extraction provenance, and proprietary-blend invariants.
   - Add fixtures for metformin standard, metformin ER/XR, unknown-release metformin, and a proprietary blend.
   - Record durable schema decisions with `bd remember`.

2. **UX and design-system foundation** — no dependency; may run in parallel with architecture
   - Own `.impeccable.md`, `DESIGN.md`, design tokens, and shared UI primitives.
   - Establish mobile-first information hierarchy and progressive disclosure.
   - Do not implement raw RxNorm-style autocomplete.
   - Avoid generic AI gradients, noisy card grids, arbitrary alert sidebars, and alarmist medical language.

3. **Backend and Gemini extraction** — blocked by architecture foundation
   - Own `services/api`.
   - Build FastAPI endpoints for extraction, normalization, confirmation, and physician-export preview.
   - Implement Gemini behind a provider interface with deterministic mock fixtures when no API key exists.
   - Validate structured output and enforce proprietary-blend rules after model output.

4. **Frontend product flow** — blocked by architecture and design foundations
   - Own `apps/web` and consume shared types/tokens rather than redefining them.
   - Build the camera/upload entry, manual autocomplete, confirmation flow, hierarchical supplement review, and physician-export preview.
   - Implement the simplified metformin choices exactly as specified later in this prompt.

5. **PostgreSQL and Apache AGE model** — blocked by architecture foundation
   - Own `migrations` and graph-model documentation.
   - Draft relational tables, AGE concepts/edges, extraction provenance, exact-drug candidates, and interaction-rule seed data.

6. **Test harness, fixtures, privacy, and security checks** — blocked by architecture foundation; may run alongside implementation
   - Own cross-cutting test scaffolding, fixtures, PHI-scrubbing tests, contract tests, and smoke/E2E setup.
   - Do not rewrite implementation owned by another open bead. Report defects as discovered-from beads unless a tiny test-only adjustment is explicitly in scope.

7. **Integration and full verification** — blocked by backend, frontend, graph, and test-harness beads
   - Reconcile shared contracts, wire services, resolve merge conflicts, update root scripts and README, and run the complete test/lint/typecheck suite.
   - Integration may edit across scopes only after the upstream beads are closed or explicitly handed off.

8. **Independent adversarial review** — blocked by integration
   - Review the integrated result for proprietary-blend hallucinations, release-profile assumptions, PHI leakage, misleading clinical language, accessibility, mobile UX, API/schema drift, and missing tests.
   - Create separate defect beads for substantive findings, linked as discovered from the review bead.

9. **Remediation and release gate** — blocked by adversarial review and any resulting P0/P1 defect beads
   - Fix accepted findings, rerun all checks, confirm acceptance criteria, and close the root bead only when the workflow is genuinely complete.

### Beads discipline

- Use `bd ready --json` to inspect unblocked work and `bd show <id> --json` for details.
- Claim atomically through Gas City (`gc hook --claim --json`) or the locally documented Beads claim command when operating outside a managed session.
- Record important architectural decisions with `bd remember "..."`; do not create memory Markdown files.
- When implementation reveals new work, create a new bead linked with a `discovered-from` dependency to the current bead. Do not silently expand scope.
- Keep bead descriptions rich enough for a fresh agent to resume without chat history: objective, owned paths, constraints, acceptance checks, and handoff notes.
- Add blocking dependencies so unfinished prerequisites do not appear in `bd ready`.
- Close a bead only after its scoped acceptance checks pass. Include changed paths and commands/results in the bead's completion notes.
- Do not close the root MVP bead until all required children, review findings, and release-gate checks are closed.
- At final handoff, report any remaining work as open bead IDs, not prose-only TODOs.
- If a Dolt remote is configured, synchronize Beads using the locally supported `bd dolt` workflow after durable updates. Never fabricate a remote or credentials.

### Gas City discipline

- Prefer an existing city pack, configured agent pool, and formula if the workspace already provides them.
- Do not place machine-local Gas City state or a new city deployment inside the product repo unless the repository is intentionally serving as the city pack.
- If the coordinator authors a reusable Gas City formula, use a v2 formula with `[requires] formula_compiler = ">=2.0.0"`, express ordering through `needs`, validate it with `gc formula show`, and let Gas City materialize the steps as beads. Keep the formula in the Gas City pack's `formulas/` directory, not arbitrarily in application source.
- Use the event/bead state as ground truth. Agent sessions are disposable; completed code, tests, decisions, and work status must survive in git and Beads.
- Avoid concurrent edits to the same files. Respect the ownership boundaries above and route integration conflicts to the integration bead.

### Required `AGENTS.md` behavior

Preserve the Beads/Codex guidance installed by `bd setup codex`. Add project-specific instructions without deleting generated hook guidance. At minimum, the effective instructions must communicate:

```markdown
## Work tracking and orchestration

This project uses Gas City (`gc`) for multi-agent orchestration and Beads (`bd`) for durable work tracking and memory.

- Run `gc prime` and `bd prime` at session start.
- Claim only one ready bead at a time and inspect it before editing.
- Use Beads for tasks, dependencies, discoveries, handoffs, and durable decisions.
- Do not create Markdown TODO lists, agent worklogs, or alternate task trackers.
- Respect bead-owned file scopes to reduce concurrent merge conflicts.
- Close work only after its scoped checks pass, and record test results in the bead.
```

After all implementation beads finish, the coordinator must reconcile the integrated MVP, run the complete validation suite, process independent review findings, and produce the final report specified at the end of this prompt.

## Design context to write into `.impeccable.md`

Create `.impeccable.md` if missing, using this as the starting design context:

```markdown
# Med Tracker Design Context

## Users

Adults managing prescriptions, OTC medications, and complex dietary supplements. Many are health-conscious, detail-oriented, and overwhelmed by tiny labels, proprietary blends, pharmacy abbreviations, and interaction risk. They want precision without feeling like they are using a hospital EHR.

## Core UX Promise

Zero-entry when possible. One clear confirmation when necessary. Never make the user understand RxNorm just to add a common medication.

## Brand Personality

Calm, competent, precise, consumer-friendly, and quietly technical. The product should feel like NASA-grade medication reconciliation distilled into a friendly mobile tool.

## Visual Direction

Mobile-first. Camera-first. High contrast. Warm clinical neutrals. Soft surfaces. Dense information only after progressive disclosure. Use restrained color for action and risk state, not decoration.

## Interaction Principles

- Default to the simplest safe choice.
- Show plain-language medication buckets first.
- Preserve uncertainty explicitly.
- Use “Not sure” as a valid path, not a failure.
- Never hide uncertainty behind overconfident medical precision.
- Every extracted ingredient should have editable provenance.

## Anti-patterns

- Do not expose raw RxNorm strings as primary user choices.
- Do not use generic AI gradient hero text.
- Do not use arbitrary left-border alert cards.
- Do not overwhelm the camera flow with clinical terminology.
- Do not imply medical diagnosis or advice.
```

## DESIGN.md expectations

Create `DESIGN.md` with concrete tokens and rationale. Include:

- color tokens with accessible contrast
- typography scale
- spacing scale
- radius and shadow rules
- component guidance for buttons, cards, inputs, camera capture area, confidence chips, medication bucket rows, and physician export matrix
- motion guidance: minimal, fast, purposeful
- voice guidance: plain-language, clinically careful, no alarmist phrasing

Then apply those tokens in Tailwind config or CSS variables.

## Frontend requirements

Implement these screens/components:

### 1. Home / Capture screen

Mobile-first page with:

- Camera/photo upload entry point
- “Add manually” autocomplete bar
- Recent intake/product list placeholder
- Trust statement: “Track meds and supplements with uncertainty clearly marked.”

A real camera API is nice but not required for this pass. A file upload control is acceptable. The UI should be production-quality enough to evaluate interaction flow.

### 2. Manual add autocomplete

When the user types `metformin 500`, show:

1. `Metformin 500 mg tablet` — `Standard tablet`
2. `Metformin ER/XR 500 mg tablet` — `Extended-release tablet`
3. `Metformin oral solution` — `Liquid`
4. `Not sure which one` — `Add as unknown release profile`

Do not show Glucophage, Glucophage XR, Fortamet, or osmotic variants unless the query contains the brand/mechanism term.

If user types `glucophage`, show brand alias results but still connect them to the consumer buckets.

### 3. Confirmation sheet

After user selects a medication bucket or after camera extraction, show a confirmation sheet/card:

- Friendly display name
- Strength
- Form
- Release profile
- Why it matters hint, only if release profile is unknown or extended-release
- “Looks right” and “Edit” buttons

For unknown release, show:

```text
Is this extended-release?
[Standard tablet] [ER/XR/24HR] [Not sure]
```

### 4. Supplement extraction review

Show extracted supplement ingredients as a hierarchy:

- Parent blend row with declared total
- Child ingredient rows with “amount not listed individually”
- Confidence indicator
- Source/evidence text if available

### 5. Physician export preview

Create a route/page that shows a clean matrix:

- Product/medication
- Ingredient/substance
- Dose/amount
- Release profile or blend quantity status
- Frequency placeholder
- Source/confidence
- Uncertainty notes

PDF generation can be a mocked or HTML-printable preview in this pass, but structure it so a true PDF export can be added later.

## Backend API requirements

Implement FastAPI service with these endpoints:

```text
GET  /health
POST /extract-label
POST /normalize-medication
GET  /fixtures/metformin
GET  /fixtures/proprietary-blend
POST /physician-export/preview
```

### `/extract-label`

Input:

- image data or fixture name
- optional label type hint

Output:

- strict extraction schema
- human review flags
- ingredient nodes
- provenance
- confidence

Behavior:

- If no `GEMINI_API_KEY`, return deterministic fixture based on request or generic demo fixture.
- If key exists, call Gemini through a small client abstraction.
- Validate output before returning.
- Run deterministic safety checks after validation.

### `/normalize-medication`

Input:

```json
{
  "query": "metformin 500"
}
```

Output:

Consumer buckets as described above.

Rules:

- Query `metformin 500` does not surface Glucophage/Fortamet as top-level choices.
- Query `glucophage 500` can surface brand-aware aliases.
- Query `fortamet 500` can surface osmotic ER as a backend exact candidate, but user-facing bucket still says Metformin ER/XR 500 mg tablet.

### `/physician-export/preview`

Input:

- list of selected meds/products/extractions

Output:

- structured matrix JSON and/or HTML fragment suitable for frontend preview

## Shared schema requirements

In `packages/schemas`, implement shared schema/types for:

- `QuantityStatus`
- `IngredientNode`
- `ProductLabelExtraction`
- `ConsumerMedicationBucket`
- `ClinicalSubstance`
- `ExactDrugProductCandidate`
- `MedicationNormalizationResult`
- `PhysicianExportMatrix`

Key enums:

```ts
export type QuantityStatus =
  | "declared_exact"
  | "declared_range"
  | "declared_approximate"
  | "declared_less_than"
  | "declared_more_than"
  | "declared_trace"
  | "declared_total_for_parent"
  | "included_in_parent_total_not_declared"
  | "not_declared"
  | "not_applicable"
  | "unreadable";

export type ReleaseBucket =
  | "standard"
  | "extended_release"
  | "delayed_release"
  | "enteric_coated"
  | "liquid"
  | "unknown";
```

For proprietary blend members:

- `quantity_status` must be `included_in_parent_total_not_declared`
- amount fields must be null
- normalized amount must be null
- explanation note should say individual amount is not printed and must not be inferred

For medication products with unknown release profile:

- `release_bucket = "unknown"`
- `user_needs_to_choose_release_profile = true`
- `normalization_status = "ingredient_strength_only"` or equivalent

## Deterministic validation rules

Implement validation helpers and tests for these rules:

1. Reject or mark human review if clinical interpretation appears in extraction output.
2. Reject or scrub PHI fields if patient identifiers are detected.
3. Reject a proprietary blend child if it has an inferred individual amount.
4. Reject a child under a blend if `normalized_amount_mg` is non-null without explicit source evidence.
5. Mark human review if confidence is below threshold.
6. Do not assume immediate-release when only `metformin 500 mg` is known and no release status is visible.
7. Do not expose brand aliases as primary autocomplete choices unless the query contains the brand.

## Database / graph requirements

Create SQL drafts in `/migrations` for PostgreSQL and Apache AGE.

Represent:

- products
- product label extractions
- ingredient nodes
- medication buckets
- exact drug product candidates
- graph concepts
- graph edges
- interaction rules
- physician export snapshots

Include Apache AGE examples, not necessarily executable in local tests:

```cypher
(:Product)-[:CONTAINS]->(:Blend)-[:HAS_MEMBER]->(:Ingredient)
(:Ingredient)-[:NORMALIZES_TO]->(:Substance)
(:Substance)-[:INTERACTS_WITH {severity: 'severe'}]->(:Substance)
```

Include an example severe rule for allopurinol + azathioprine as a seed fixture. Keep it neutral and clinician-verification-oriented.

## Tests required

Add tests that pass locally without external APIs.

Minimum backend tests:

- `/health` returns OK
- `/normalize-medication` with `metformin 500` returns standard, ER/XR, oral solution, not sure
- `/normalize-medication` with `metformin 500` does not return Glucophage/Fortamet top-level
- `/normalize-medication` with `glucophage 500` returns a brand alias mapped to the right bucket
- proprietary blend fixture has parent total and null child amounts
- validation fails if a proprietary blend child receives inferred amount
- no PHI appears in returned extraction text fields

Minimum frontend tests:

- manual add renders metformin bucket results
- selecting unknown release shows the ER confirmation question
- supplement blend review displays “amount not listed individually” for child rows
- physician export preview renders matrix columns

Minimum end-to-end or smoke test:

- user types `metformin 500`, selects standard tablet, sees confirmation summary

## Security and privacy constraints

- Do not include secrets.
- Do not store raw patient PHI in fixtures.
- Do not include patient name, DOB, address, phone, Rx number, insurance ID, or pharmacy account number in extracted text.
- If fixture text includes PHI-like data for testing, it must be synthetic and scrubbed before response.
- Include a short privacy note in docs explaining that raw images should eventually be stored only with explicit user consent and otherwise processed transiently with image hash/provenance.

## Medical safety constraints

- The app is a tracker and physician-export tool, not a diagnosis or prescribing tool.
- Do not make definitive clinical recommendations.
- For interaction placeholders, use language such as “Potential severe interaction — verify with clinician.”
- Keep detailed clinical interaction reasoning out of MVP UI unless backed by a curated rule with citation/provenance fields.

## Implementation quality bar

- TypeScript types should be explicit.
- API request/response contracts should be typed.
- Use JSON Schema/Zod/Pydantic where appropriate.
- Tests should use fixtures and mocks.
- Keep UI components small and composable.
- Keep backend Gemini integration behind an interface so model providers can be swapped.
- Add `README.md` with local setup and test commands.
- Add `docs/architecture.md` explaining the separation between consumer UX bucket, clinical substance, exact drug candidate, graph rule, and physician export.
- Preserve or add `AGENTS.md` guidance for Gas City/Beads and Codex integration; do not create a Markdown agent worklog.

## Suggested scripts

If using pnpm:

```json
{
  "scripts": {
    "dev": "pnpm --parallel dev",
    "dev:web": "pnpm --filter web dev",
    "test": "pnpm -r test",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck"
  }
}
```

For Python service, include either Makefile targets or README commands:

```bash
cd services/api
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest
uvicorn app.main:app --reload --port 8000
```

## Acceptance criteria

The build is acceptable when:

1. The repo has a working web UI and FastAPI service scaffold.
2. The UI shows consumer-friendly metformin choices.
3. `metformin 500` does not show Glucophage/Fortamet/osmotic as top-level choices.
4. Proprietary blend children never receive inferred amounts.
5. The API works with mock Gemini fixtures when no API key is present.
6. A physician export preview matrix exists.
7. `AGENTS.md` preserves Gas City/Beads guidance, and `.impeccable.md`, `DESIGN.md`, README, architecture docs, migrations, fixtures, and tests exist.
8. Tests pass locally or any failing tests are explicitly reported with the reason and the smallest next fix.

## Final response format from Codex

When done, report:

- Gas City workflow/root bead ID and the implementation/review bead IDs
- Beads closed, still open, or blocked, with one-line status for each
- Files created/modified
- Commands run and pass/fail results
- Any unresolved gaps
- Exact next command for me to run locally

Do not ask clarifying questions. Make pragmatic decisions and implement the best MVP slice now.
