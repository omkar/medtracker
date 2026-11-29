# medtracker — Product & Build Plan

**This is the authoritative, durable shared context for the medtracker rig** (TractRecord
convention: `CLAUDE.md` is a thin pointer; this file is the source of truth every agent
session reads first). Refined 2026-07-03/04 from — and superseding —
`~/Code/codex_cli_gascity_beads_medtracker_build_prompt.md` (the "Codex draft");
`~/Code/medtracker-plan.md` is the pre-rig draft of this same document.

Build agent: **Claude Code** (not Codex). Orchestration: **Gas City** rig inside
a local `combo-city` workspace. Work tracking: **Beads** (`bd`), per-rig.

---

## 1. Vision

This is the original product plan. The implemented record, correction, and totals
contract is owned by [CLINICAL_DATA.md](CLINICAL_DATA.md); its current-stage limits
apply to the quantitative examples and future acceptance targets below.

A consumer web app that tracks prescriptions, OTC meds, and complex dietary supplements —
and turns that list into a **printable one-page "Doctor Sheet"** that communicates what a
person actually takes, at the level of detail a clinician needs, weighted by what matters.

> Consumer simplicity up front, medical precision underneath. *(unchanged from Codex draft)*

**North-star journey (the "Dad test"):** Dad — or his adult child sitting next to him —
adds everything on his counter (Centrum Silver, fish oil, metformin, tirzepatide pen) in
under ten minutes using camera capture or simple search, answers a few plain-language
confirmations, and prints a sheet he can hand to his doctor. The sheet leads with
tirzepatide and metformin, aggregates his real daily vitamin/mineral intake across
products, and relegates guar gum to fine print — without hiding it.

The MVP is a **medication reconciliation list + doctor sheet**, not an adherence app.
No daily check-offs, no reminders, no streaks. (Explicit scope decision — see §9.)

## 2. What changed from the Codex draft

| Area | Codex draft | This plan | Why |
|---|---|---|---|
| Physician export | Screen #5, a "preview matrix" | The hero artifact; designed print document with information hierarchy | The core user story is conveying the list to a doctor/loved one |
| Significance | Not addressed | Two-level model: product sections + substance tiers (§4) | Tirzepatide and guar gum cannot carry equal visual weight — but a deliberate D3 2000 IU softgel must never be buried either |
| Extraction provider | Gemini (`gemini-3.5-flash` / `3.1-pro-preview`) | Claude API (Anthropic SDK) behind the same provider interface | One vendor across build and runtime; fixture mode preserved |
| Visual direction | "Warm clinical neutrals, soft surfaces" | Pure white background, cool neutrals, hairline borders, one cool accent — crisp (§7.3) | Owner directive; also counters the known model drift toward cream/terracotta defaults |
| Aggregation | Not addressed | Substance-level daily totals for anything that comes from 2+ products, with each product's part (§5.3) | "Vitamin D: 5,800 IU per day from 3 products" is what clinicians actually want |
| Frequency | "Placeholder" | Real regimen model: dose qty, schedule, PRN, timing (§6) | A doctor sheet without regimen is incomplete |
| Stack | pnpm monorepo: Next.js + Python FastAPI + Apache AGE drafts | Single Next.js app, TypeScript end-to-end, Drizzle + Neon, no graph DB (§7) | Match the proven calculated-path template; kill polyglot integration risk |
| Form factor | Mobile-first throughout | Mobile-first capture, desktop-class review & sheet | Caregivers and elderly users review/print on desktop/iPad |
| Agent workflow | `bd setup codex`, AGENTS.md, standalone repo | Gas City **1.3** rig in combo-city: `bd setup claude`, CLAUDE.md → PLAN.md pointer, formula-driven dispatch, convoys per phase, converge loop for the release gate (§10) | Matches how combo-city actually works, on the current gc release |
| Work graph | 9 beads incl. FastAPI + AGE lanes | Simplified phased graph (§11) | One language/app removes the integration-heavy lanes |

**Carried forward unchanged (still the right calls):**
- Consumer-bucket autocomplete; never expose raw RxNorm strings (metformin example verbatim, §5.1)
- Three-layer medication identity: `consumer_medication_bucket` / `clinical_substance` / `exact_drug_product_candidate`
- Proprietary-blend rule: never infer child amounts — non-negotiable
- AI extraction is perception, not clinical interpretation
- Works fully without an API key (deterministic fixtures)
- Uncertainty is a first-class, visible state ("Not sure" is a valid path)
- All medical-safety and PHI constraints (§8)

## 3. Users

- **Primary: the older adult self-manager.** Dad. Manages 3–10 products. Needs large
  type, low friction, forgiving flows. Prints things.
- **Secondary: the caregiver.** Adult child entering or auditing on a parent's behalf,
  likely on desktop. Wants density, speed, and confidence the data is right.
- **The reader (not a user of the app): the clinician or loved one** holding the printed
  sheet. Has ~90 seconds. The sheet is designed for *them*.

MVP is single-profile. The schema includes a `person` entity from day 1 so
multi-profile ("I manage Mom's and Dad's lists") is an additive change (§9, open item).

## 4. The significance model: product sections + substance tiers

The mechanism that makes tirzepatide ≠ guar gum. It is **presentation weight, not a risk
score** — deterministic, curated, and never framed as clinical judgment in UI copy.

It answers two different questions with two separate mechanisms. (An earlier draft used
one substance-tier mechanism for both, which mis-handled cases like a standalone
D3 2000 IU softgel: below the vitamin D UL, it would have been condensed into the
multivitamin aggregate — but a product the person deliberately takes must always be a
visible line item. Product visibility is about *intent*; substance treatment is about
*pharmacology in aggregate*.)

### 4.1 Product placement (which section a product's row appears in)

Trivially deterministic, and **no product is ever demoted**: every product the person
takes gets exactly one row in Section 1 or Section 2 of the sheet (§5.4).

1. Rx-labeled product → **Section 1 — Prescription medications**.
2. Everything else → **Section 2 — OTC medications & supplements**, ordered within the
   section: products with OTC drug actives first (aspirin 81 mg, famotidine), then
   standalone supplements and botanicals (D3, fish oil, melatonin, ashwagandha), then
   multivitamins/multis last (Centrum Silver).

The `minor` tier below applies only to *ingredients*, never to products.

### 4.2 Substance tiers (how a substance is treated in the aggregate views)

> **Revised 2026-10-21 (owner decision, from real use).** The sheet no longer has a
> tier-filtered "notable ingredients" section. A reader could not get from it what they
> needed: it renamed label ingredients ("vitamin d" for "Vitamin D3 (as
> cholecalciferol)"), left routine ones out (bamboo extract), and repeated what the
> per-product detail already said. Tiers still order and mark substances and decide the
> above-UL note, but every ingredient is shown under its product, and any substance from
> two or more products is added up regardless of tier (§5.3, §5.4).

| Tier | Name (internal) | On the sheet | Examples |
|---|---|---|---|
| 1 | `rx` | Named in its product's Section 1 row | tirzepatide, metformin, lisinopril |
| 2 | `notable` | In its product's ingredient list (Section 3); combined in Section 4 when from 2+ products; any nutrient whose total ≥ UL is listed in Section 4 even from one product, with the neutral note | aspirin, St. John's Wort, melatonin, ashwagandha, any nutrient whose total ≥ UL |
| 3 | `routine` | In its product's ingredient list (Section 3); combined in Section 4 when from 2+ products | the ~26 Centrum Silver micronutrients at totals < UL, benfotiamine, PABA |
| 4 | `minor` | In its product's ingredient list, shown dimmed as inactive; never combined | guar gum, cellulose, dyes, rice flour |

Assignment rules (ordered; first match wins):

1. Declared active of an Rx-labeled product → `rx`.
2. Substance is in the curated OTC-drug-actives list (acetaminophen, ibuprofen, aspirin,
   famotidine, diphenhydramine, loperamide, …) → `notable`.
3. Substance registry flags `known_interactor` or `narrow_therapeutic_index`
   (St. John's Wort, grapefruit extract, …) → `notable`.
4. Nutrient whose **computed daily total across all products (§5.3) ≥ its NIH Tolerable
   Upper Intake Level (UL)** → `notable`, with the neutral above-UL flag. Totals below
   UL stay `routine` — no %DV threshold, since multivitamins routinely exceed 100% DV
   harmlessly, and B vitamins without a UL (e.g. B12) can never elevate on dose alone.
5. Botanical / non-nutrient supplement active → `notable` by default (the unregulated
   wildcard category clinicians most want to see), unless registry marks it `minor`.
6. Listed under the label's "Other ingredients" section, or in the curated excipient
   list → `minor`.
7. **Unmatched/unknown substance:** from an active-ingredients label section → `notable`
   with an `unverified` marker; from an other-ingredients section → `minor`. Uncertainty
   is elevated or preserved — never silently buried.

Both mechanisms are pure functions over (product type, label section, registry entry,
regimen-weighted totals) — fully unit-testable with fixtures.

**Worked example — the D3 2000 IU case:** Dad takes a standalone D3 2000 IU softgel plus
Centrum Silver (1000 IU vitamin D). The softgel gets its own Section 2 row ("Vitamin D3
2000 IU — 1 softgel daily") — visible regardless of dose, because he chose to take it.
The *substance* vitamin D totals 3,000 IU across two products: below the 4,000 IU UL, so
Section 4 shows it as "Vitamin D · 3,000 IU (75 mcg) per day" with each product's part in
its label's wording. If a third D source pushed the total past 4,000 IU, rule 4 adds the
neutral above-UL note to that row. No ambiguity, because products and substances are
judged separately.

### 4.3 Substance registry (curated seed data, in-repo)

`SubstanceRegistryEntry`: normalized name, synonyms/aliases, kind
(`rx_active | otc_drug_active | nutrient | botanical | excipient | other`), default tier,
flags (`known_interactor`, `narrow_therapeutic_index`), and for nutrients: DV, UL, and
unit-conversion data (see §5.3). MVP seed: ~150–250 entries covering the top Rx actives,
common OTC actives, every nutrient on a Centrum-class label, ~30 common botanicals, and
~40 common excipients. Grows over time; later backed by RxNorm/DSLD (§7.4) behind the
same interface.

## 5. Core product behaviors

### 5.1 Manual add — consumer buckets (unchanged from Codex draft)

Typing `metformin 500` shows exactly:
1. `Metformin 500 mg tablet` — Standard tablet
2. `Metformin ER/XR 500 mg tablet` — Extended-release tablet
3. `Metformin oral solution` — Liquid
4. `Not sure which one` — Add as unknown release profile

Brand names (Glucophage, Fortamet, …) are aliases surfaced only when the query contains
them; osmotic/mechanism variants live only in `exact_drug_product_candidate`.
Unknown release ⇒ `release_bucket: "unknown"`, `user_needs_to_choose_release_profile: true`,
and the confirmation sheet asks which form or release type appears on the label. It offers
only catalog-supported variants for that medication plus *Not sure*; unsupported choices
remain unknown rather than creating a medication variant.

### 5.2 Camera/photo extraction (unchanged rules, adjusted priority)

Snap or upload a Supplement Facts / Drug Facts / Rx label → Claude structured extraction →
hierarchical review screen (parent blend rows with declared totals; child rows showing
"amount not listed individually"; per-row confidence + editable provenance). Extraction
is perception only. Ships in Phase 3 — *after* the doctor sheet, because manual add +
fixtures prove the sheet first (§11).

### 5.3 Daily totals across products (new)

For current calculation eligibility and uncertainty handling, see
[Totals honesty](CLINICAL_DATA.md#totals-honesty). The following describes the
target aggregation behavior once contributions are eligible.

For each registry substance listed as an active ingredient in two or more products,
compute total daily intake across those products using each product's regimen (e.g.,
Centrum Silver 1/day + D3 softgel 1/day + calcium chew 2/day → total vitamin D), and keep
each product's part with the label's own wording for the breakdown. Unmatched names and
excipients are never combined: equal label text does not prove the same substance.

Honesty rules:
- Sum only `declared_exact` amounts with registry-convertible units (per-substance
  IU↔mcg factors, e.g. vitamin D 40 IU = 1 mcg; where conversion is form-dependent and
  ambiguous — vitamin A retinol vs. beta-carotene — do **not** combine; show per-unit
  subtotals side by side).
- Blend members and `not_declared` amounts are never estimated; the total renders as
  `"≥ 1,200 mg + unquantified amounts in 2 products"`.
- Each product's part is shown; a part that cannot be counted says why ("amount not
  stated", "in a blend, amount not listed", "daily amount unknown until the dose is
  confirmed").
- A total exceeding the registry UL gets a neutral, factual flag with the reference
  value: *"Total exceeds NIH upper intake level (4,000 IU) — worth mentioning to your
  clinician."* Factual citation, never alarmist, never diagnostic.
- A substance from 2+ products is combined **even when no amount is quantifiable**;
  its row says what is unknown instead of dropping the product. A single-product
  ingredient (St. John's Wort inside one "sleep blend") is listed under its product,
  never hidden.

### 5.4 The Med Summary (the hero artifact; formerly "Doctor Sheet")

> **Renamed 2026-10-21 (owner decision).** The list serves doctors, pharmacists, the ER,
> caregivers and family, so the app calls it the **Med Summary**: "Summary" in the top
> menu, "Medication & Supplement Summary" as the printed heading (`src/lib/naming.ts`).
> "Sheet" below and in code (`src/lib/sheet`, the `/sheet` route) is the internal name.

A print-designed document (print CSS first; PDF later). **This tool is most valuable for
people with many products** — the design target is a 15–25 product household, not a tidy
5-product one. The scaling promise is therefore not "one page total" but:

> **Sections 1–2 — the complete product list with directions — always fit on page 1**,
> at any realistic product count. The ingredient sections (3 and 4) follow on page 1 when
> they fit, and otherwise flow to page 2 or the back (suggest double-sided printing),
> never splitting one product's ingredients across pages.

This is achievable because sections 1–2 use compact single-line product rows
(calculated-path merged-row density applies here, not on the entry screens). Row height and type size step down within a
fixed legibility floor as product count grows; the large-print variant simply runs longer
and paginates.

Layout:
- **Header:** person's name (optional, user-entered) and date generated. Nothing else:
  no product count and no disclaimer footer (owner decision 2026-10-21). Each
  ingredient entry says whether its amounts are per day or per label serving.
- **Section 1 — Prescription medications** (product rows, §4.1): one line per product —
  simple name + strength + form/release (ER called out), regimen, optional "what it's
  for" (user-entered), uncertainty notes (e.g., "release profile not confirmed"). The
  form is left off the name when the directions already name it ("2 capsules once
  daily").
- **Section 2 — OTC medications & supplements** (product rows, §4.1): one line per
  product, ordered OTC-drug-actives → standalone supplements/botanicals → multis. A
  multivitamin's row summarizes ("Centrum Silver — 1 tablet daily"); its contents live in
  sections 3–4. Together, sections 1–2 are the
  **complete** list of everything taken — nothing is demoted out of them.
- **Section 3 — Ingredients by product** (after the list; page 2/back when it doesn't fit): per product, the complete
  ingredient list in the label's wording, as amounts **per day** where the dose is
  confirmed ("per day, from 1 capsule once daily (label serving: 2 capsules)"), else per
  label serving and marked as such. Blend members show "—" under their blend; inactive
  ingredients are dimmed. Completeness without noise.
- **Section 4 — Combined across products** (follows section 3): one row per substance
  that comes from two or more products — the per-day total and each product's part
  ("Vitamin D · 75 mcg (3,000 IU) · PureHeart K2D: Vitamin D3 (as cholecalciferol)
  50 mcg; D3 drops: Vitamin D3 1,000 IU"), plus any single-product daily amount at or
  above its NIH UL with the neutral note. When nothing overlaps, one line says so.
- **Large-print variant** toggle (bigger type, same sections, sheet runs longer).

Every printed sheet is generated from a **stored snapshot** of the contributing data
(`sheet_snapshots`), so a sheet handed to a doctor is reproducible later even after the
list changes.

Screen counterpart: the sheet is also the app's main "review" view (screen-optimized,
same hierarchy), with a persistent affordance throughout the app: "Your sheet · 6
products · Print". Entry flows always visibly feed the artifact.

### 5.5 Screens (MVP)

1. **Home / list** — current products grouped by tier, add via search bar or
   camera/upload button, sheet affordance. Trust line: "Track meds and supplements with
   uncertainty clearly marked."
2. **Add — autocomplete** (§5.1) and **confirmation sheet** (name, strength, form,
   release, "why it matters" hint only when release is unknown/ER; Looks right / Edit).
3. **Regimen step** - dose quantity + schedule in one compact row ("1 tablet, every
   morning"), PRN option, skippable under the
   [unknown-facts contract](CLINICAL_DATA.md#unknown-facts-and-legacy-records).
4. **Extraction review** (Phase 3) — hierarchical blend view (§5.2).
5. **Doctor Sheet** — screen view + print view (§5.4).

Density philosophy: default type is calm and large (elderly primary user); the
**review and sheet screens** are where calculated-path-style density applies (merged
rows, inline editing, keyboard nav). Desktop gets the two-region layout
(list + detail rail); mobile gets the pull-up sheet — the same dual-layout pattern as
`calculated-path/src/components/gpa/CourseRailLayout.tsx`.

## 6. Domain model

Entities (Drizzle/Postgres; types shared app-wide from `src/lib/schemas`):

- `person` — profile placeholder (MVP: one per user). name (optional), created_at.
- `product` — something the person takes. label_name, kind
  (`rx | otc_drug | supplement`), form, brand (nullable), links to extraction or manual
  source, per the three-layer identity model:
  - `consumer_medication_bucket` (display fields, release_bucket, needs-choice flag, hint, confidence)
  - `clinical_substance` (ingredient, precise_ingredient, strength{amount, unit, basis})
  - `exact_drug_product_candidate` (rxnorm candidate/cui, ndc, brand, release specifics, normalization_status, source)
- `ingredient_node` — per-product ingredient tree (parent/child for blends). name,
  matched registry substance (nullable = unverified), amount, unit, `quantity_status`,
  label_section (`active | other`), provenance (source text + method), confidence.
- `regimen` — per product: dose_quantity, dose_unit (product units: tablet/capsule/mL/…),
  schedule (`daily | twice_daily | weekly | as_needed | custom_note`), timing
  (`morning | evening | with_food | …`, optional), prn flag, notes, start_date (optional),
  prescriber (optional free text).
- `substance_registry` — §4.3 (seeded from in-repo data files; user data never edits it).
- `interaction_rule` — curated seed only in MVP (allopurinol + azathioprine example),
  substance-pair + severity + citation + clinician-verification language. **No UI in
  MVP** beyond the sheet's neutral flags; a plain table now, graph DB never assumed.
- `sheet_snapshot` — frozen JSON of a generated Doctor Sheet + generated_at.
- `label_extraction` — raw structured extraction + validation flags + provenance
  (image hash, model, prompt version); images processed transiently, not stored (§8).

Key enums carried from the Codex draft verbatim: `QuantityStatus` (11 values incl.
`included_in_parent_total_not_declared`), `ReleaseBucket`
(`standard | extended_release | delayed_release | enteric_coated | liquid | unknown`).
New: `SignificanceTier` (`rx | notable | routine | minor`), `LabelSection`,
`ScheduleKind`, `AggregationCompleteness` (`exact | partial_unknown | units_not_combined`).

### Deterministic validation rules (carried + extended)

1. Blend child with a non-null amount and no explicit source evidence → reject.
2. Blend children must be `included_in_parent_total_not_declared` with null amounts.
3. Clinical-interpretation language detected in extraction output → flag human review.
4. PHI-like identifiers detected in extraction text → scrub, flag.
5. Confidence below threshold → human review.
6. `metformin 500` with no visible release info must not assume immediate-release.
7. Brand aliases never top-level unless query contains the brand.
8. *(new)* Daily totals must never include a non-`declared_exact` contribution.
9. *(new)* Tier assignment must be reproducible: same inputs → same tier (pure function).
10. *(new)* A sheet snapshot must render identically after registry updates.

## 7. Tech stack & architecture

**One Next.js app. TypeScript end-to-end. No Python service, no monorepo, no Apache AGE.**

| Layer | Choice | Precedent |
|---|---|---|
| Framework | Next.js (App Router, current major), React, TS `strict` | calculated-path & TractRecord |
| Styling | Tailwind CSS 4 + shadcn/ui + CSS variables (light/dark) | calculated-path |
| State | React Context + memoization (`PlannerContext` pattern); no Redux/Zustand | calculated-path |
| DB | Neon Postgres + Drizzle ORM + committed migrations | both repos |
| Auth | Better Auth: Google OAuth + Resend magic links (magic links are elderly-friendly) | calculated-path |
| Persistence | Hybrid: signed-out → localStorage; signed-in → server autosave (scenarios pattern) | calculated-path |
| Extraction | **Claude API** via the official Anthropic TypeScript SDK, behind the `LabelExtractor` provider interface: label photo as a base64 image block + `client.messages.parse()` with the Zod extraction schema (structured outputs guarantee schema-valid JSON; high-res vision handles tiny label type). Deterministic fixtures when `ANTHROPIC_API_KEY` is absent. Model env-configured: `ANTHROPIC_MODEL_EXTRACTION` (default `claude-opus-4-8`; can be pointed at a cheaper model later if extraction volume warrants) | user decision (2026-07-03) |
| API surface | Next.js route handlers / server actions (`extract-label`, `normalize-medication`, sheet snapshot CRUD) — same contracts as the Codex draft's endpoints, minus the separate service | — |
| Object storage | **Cloudflare R2**: private bucket (`medtracker-data`) for large data files — registry snapshots, DSLD/label datasets, fixtures too big for the repo — and, later, consented label-image storage; public bucket only if product imagery is ever needed | calculated-path (R2 catalog buckets) & TractRecord (R2 media adapter) |
| Testing | Vitest (unit: tiers, totals, validation, bucket search) + Playwright (e2e incl. print view) | calculated-path |
| Hosting | Vercel + Neon (branch-per-preview) | both repos |
| Analytics | GA4 + Vercel Analytics from launch, Google Search Console at launch; product events via the calculated-path allowlist pattern (single source schema, test-enforced) | both repos |

**Why this beats the Codex stack for this project:** every performance and density
property the user wants to replicate from calculated-path *is a property of this exact
shape* — ISR/static where possible, tree-shakeable UI kit, context memoization, print
via media queries, localStorage hybrid. A FastAPI split adds a second language, deploy
target, test harness, and contract-drift surface — the Codex draft needed a whole
"integration bead" mostly to pay for it. The AGE graph layer was speculative; a curated
`interaction_rule` table preserves the concept with zero infra. The graph *model* stays
documented in `docs/architecture.md` so a future graph DB remains an additive migration.

### 7.1 Repo layout (rig: `combo-city/medtracker/`)

```
CLAUDE.md                  # thin pointer → docs/PLAN.md (TractRecord convention)
docs/PLAN.md               # this document
docs/architecture.md       # identity layers, tier model, future graph notes
docs/design/               # sheet mockups, print samples
DESIGN.md                  # tokens + component guidance (see §7.3)
.impeccable.md             # design context (carried from Codex draft, updated)
src/app/                   # routes: (app) list/add/sheet, api handlers
src/components/            # ui/ (shadcn) + med/ (domain components)
src/lib/schemas/           # Zod schemas + TS types (single source of truth)
src/lib/registry/          # substance registry seed data + lookup
src/lib/tiers/             # significance assignment (pure)
src/lib/totals/            # aggregation engine (pure)
src/lib/normalize/         # consumer-bucket search + brand aliasing
src/lib/extraction/        # LabelExtractor interface, Claude client, fixtures, validators
src/db/                    # Drizzle schema + client
src/seed/                  # idempotent seeds: registry, demo fixtures
tests/ / e2e/              # Vitest + Playwright
.beads/                    # bd init (per-rig)
.env.example
```

### 7.2 Performance budget (the calculated-path bar)

- Autocomplete over the bucket dataset is local/in-memory after first load: &lt; 100 ms.
- List/sheet render from local state instantly; server sync is background.
- Tier + totals computation is pure/synchronous — no spinners on the sheet, ever.
- Bundle discipline: shadcn/Radix/lucide only; no date/state/validation megalibs
  (Zod is the one validation dependency, shared client/server).

### 7.3 Design language

**Palette: white, cool, crisp — never warm (owner directive, 2026-07-03).** No warm,
"paper," cream, off-white, beige, terracotta, or amber tones anywhere — screen or print
styling. This supersedes the Codex draft's "warm clinical neutrals / soft surfaces"
visual direction, and `.impeccable.md` must be authored with this palette, not that one.

This is also a known model failure mode: coding agents drift toward a default house
style of cream (`#F4F1EA`-ish) backgrounds, serif display type, and terracotta accents,
and generic "don't use cream" instructions merely shift them to a different fixed
palette. So DESIGN.md pins **concrete tokens**, and implementation agents use them —
never a substituted palette. Baseline (Phase 1.3 finalizes within this direction):

- **Background:** pure white `#FFFFFF`. Surfaces stay white and separate with hairline
  cool-gray borders (`#E5E7EB` range) and minimal shadow — no tinted card backgrounds.
- **Text:** near-black (`#111827` range); secondary text in cool grays.
- **One accent:** a single crisp cool blue (`#2563EB` range) for actions and links only.
- **State color carries meaning only** — success/destructive/uncertainty markers used
  sparingly and semantically, never decoratively; uncertainty markers lean neutral
  gray-blue rather than alarm colors.
- **Typography:** clean sans-serif throughout, tight and legible (calculated-path's
  tool typography is the reference); no serif display faces, no italic word-accents.
- **Crisp means:** high contrast, sharp hairline rules, small radii, minimal shadow,
  whitespace — not tinted groupings — as the separator.
- **No cards, no redundant labels, little copy (owner directive, 2026-10-21).** Lists are
  plain rows divided by spacing and hairline rules, not bordered boxes. A chip or label
  never repeats what its heading already says (no "Prescription" chip under
  "Prescription medications"). Help text appears only where a person would otherwise
  get the entry wrong; a screen does not explain itself.

Carried from the Codex draft (still binding): high contrast, restrained color for
action/risk state, progressive disclosure, no AI gradients, no alarmist language, and
its anti-patterns list. Added: **print is a first-class design target** (DESIGN.md must
spec the sheet's print typography/margins alongside screen tokens — pure black-on-white,
no tinted table fills), and **a large-type accessibility mode** is a token-level concern
from day 1.

### 7.4 Data sources roadmap

- **MVP:** in-repo curated seeds — bucket data for ~50 common medications (enough to
  demo metformin-class behavior credibly), substance registry (§4.3), fixtures for:
  metformin standard / ER / unknown-release, Centrum Silver (full micronutrient label),
  a proprietary-blend product, tirzepatide (Rx), fish oil.
- **Later, behind existing interfaces:** RxNorm API (exact candidates + brand aliases),
  NIH DSLD (supplement labels by UPC), openFDA (NDC/imprint). The three-layer identity
  model is already shaped for this. Bulk datasets (DSLD dumps, registry snapshots) live
  in the R2 private bucket, not the repo.

## 8. Safety, privacy, medical constraints (carried forward, binding)

- Tracker and export tool — never diagnosis, prescribing, or definitive clinical advice.
- Interaction/UL language is neutral and clinician-verification-oriented
  ("worth mentioning to your clinician", "verify with clinician").
- No PHI in fixtures; synthetic test data only; extraction scrubs patient identifiers
  (name, DOB, address, phone, Rx number, insurance/pharmacy IDs).
- Label images processed transiently by default; stored only with explicit consent;
  provenance kept as image hash + model/prompt version.
- No secrets in repo; `.env.example` only.
- The user's own name on their own printed sheet is user-entered and optional.

## 9. Explicit scope decisions & open items

**Out of MVP (deliberate):** adherence logging/check-offs, reminders, interaction-check
UI (seed data only), share links (paper is the MVP sharing mechanism; calculated-path's
share-link infra can be lifted later), PDF file generation (print CSS first), native
camera PWA polish (file upload acceptable), multi-profile management.

**Resolved decisions (owner, 2026-07-03):**
1. **Auth:** anonymous-localStorage-first with optional sign-in from day 1 (Better Auth,
   Google OAuth + Resend magic links — the calculated-path pattern).
2. **Multi-profile:** ships after MVP; `person` entity in the schema from day 1.
3. **Extraction provider:** Claude (Anthropic SDK) — see §7. The `LabelExtractor`
   interface still keeps providers swappable.
4. **Adherence tracking and interaction-check UI:** both reconsidered after MVP, not in it.
5. **Analytics:** GA4 + Vercel Analytics + Search Console (§7).
6. **Storage:** Cloudflare R2 for images/large data files (§7).
7. **Name:** continue with **medtracker** as the working rig/app name; a real product
   name will be chosen and swapped in later.

**Open items (owner decisions — agents must not resolve unilaterally):**
1. **Final product name** (pre-launch; "medtracker" until then).

## 10. Gas City 1.3 / Claude workflow

### 10.0 Toolchain state & required actions (verified 2026-07-03)

- `gc` **1.3.2** installed; combo-city is already fully migrated to packs v2
  (`gc doctor` passes every v2 check). **Upgrade to 1.3.3 before scaffolding** — it
  fixes the Mayor launching built-in formulas (`brew upgrade gastownhall/gascity/gascity`).
- ⚠️ **`bd` 1.0.5 (Homebrew) is the withdrawn release with a known data-corruption
  bug.** Gas City 1.3.1 explicitly pinned beads to 1.0.4 for this reason, and the beads
  releases page no longer lists 1.0.5 (latest stable: 1.0.4). The Homebrew `beads`
  formula still ships 1.0.5. **Do not run `bd init` for the medtracker rig until bd is
  on 1.0.4 (or a newer fixed release)**, and check the existing TractRecord store with
  `gc beads health`.
- `gc doctor` warnings to clear when convenient: 34 imported formulas still use the
  deprecated `contract = "graph.v2"` header (refresh the gascity-packs import pin to a
  current revision, or enable `[daemon] formula_v2`); the `dolt-health` scheduled order
  is overdue (`gc order check`, then `gc order run dolt-health`).

### 10.1 One-time scaffold (1.3-native)

1. Register the rig with `gc rig add medtracker` — 1.3.2+ materializes rig skills
   immediately (including out-of-tree rigs), so prefer it over hand-editing
   `city.toml`. Imports are packs-v2 pinned with locks, mirroring the TractRecord
   entry; run `gc doctor` afterward — it emits exact `gc import install` commands for
   any missing pack imports.
2. `git init`, `bd init` (only after the bd version fix in §10.0), then
   `bd setup claude --check` → `bd setup claude` if missing (built-in recipe; replaces
   the Codex draft's `bd setup codex` / AGENTS.md instructions).
3. `CLAUDE.md` = thin pointer to `docs/PLAN.md`; commit this plan as `docs/PLAN.md`.
4. **Materialize work through the pack's formula library rather than hand-creating the
   bead graph.** The imported pack ships `build-from-plan` (authoritative plan →
   decomposition → implementation → review), plus `design-review`, `code-review-base`,
   `gap-analysis`, `fix-loop-base`, and `mol-review-quorum`. Validate with
   `gc formula show build-from-plan`, then have the Mayor launch it against this
   document (the 1.3.3 fix is what makes Mayor-launched built-in formulas reliable).
   Hand-create via `gc bd --rig medtracker create …` only the beads no formula covers.

### 10.2 Dispatch primitives (what 1.3 adds and how we use each)

- **Formulas v2 → workflow DAGs.** Formulas compile into dependency-gated workflow
  trees run by the dispatch subsystem: decompose into beads, fan ready ones out to
  agents, gate each step, retry failures, drive to completion outside any single
  session. Any custom medtracker formula must be v2: `[requires] formula_compiler =
  ">=2.0.0"` (the `contract = "graph.v2"` header is deprecated), `{{convoy_id}}`
  templating (`{{bead_id}}` was removed in 1.3), ordering via `needs`, stored in the
  pack's `formulas/` directory — never in medtracker app source.
- **Convoys per phase.** Each §11 phase's beads are grouped as a convoy (`gc convoy
  create`, `add`, `status`); `gc convoy stranded` catches orphaned work,
  `check`/`land` close a phase only when every bead in it is closed. This replaces the
  Codex draft's prose-only "close the root bead when children are done" discipline
  with an enforced primitive. (Convoys track related work; they're distinct from the
  formula-compiled workflow DAGs.)
- **Converge for the release gate.** Phase 4 runs as a bounded convergence loop —
  root bead + a fix-loop formula + a gate — instead of a hand-shepherded
  review→fix→re-review cycle. Gate condition: `pnpm test`, lint, typecheck, and
  Playwright all green plus a clean review pass; bounded `max-iterations`;
  `gc converge test-gate` to dry-run the gate; final `gc converge approve` is the
  human release decision (§11 Phase 4).
- **Orders for recurring ops (post-MVP).** Scheduled/event-driven dispatch as flat
  `orders/*.toml` — e.g. a weekly substance-registry refresh against RxNorm/DSLD, or a
  nightly e2e sweep, once those exist. Not needed for the MVP build itself.

### 10.3 Session contract (every agent session)

- `gc prime` then `bd prime` at start.
- Claim one ready bead atomically (`gc hook --claim --json`); `bd show <id> --json`
  before editing; work only the claimed bead's declared file scope.
- Durable decisions via `bd remember`; discovered work becomes `discovered-from` beads —
  no scope creep, no Markdown TODO/worklog files.
- Close beads only with scoped acceptance checks passing; record commands + results in
  completion notes. Worktrees for parallel lanes per the TractRecord pattern.
- 3–4 active workers max — the simplified stack has fewer isolated lanes than the Codex
  draft's 4–6.

## 11. Delivery plan (bead-sized phases)

Each task below becomes one bead citing its ID; acceptance checks (AC) are the close
gate. Phases are materialized preferentially through the pack's v2 formulas and grouped
as **convoys** (§10.2) — one convoy per phase, closed via `gc convoy land` only when
every bead in it is closed. Hand-created beads only where no formula fits.

**Phase 0 — Rig & scaffold** *(sequential, single agent)*
- 0.1 Rig registration + repo scaffold (Next.js, Tailwind, shadcn, Drizzle, CI basics,
  `.env.example`). AC: `pnpm dev` runs; typecheck/lint/build pass; CLAUDE.md → PLAN.md.
- 0.2 Vercel + Neon + R2 provisioning (bootstrap script pattern from TractRecord;
  `gh`, `vercel`, `neon`, and `wrangler` CLIs are already installed and authenticated on
  the dev machine, so this is scriptable end-to-end). AC: preview deploy with migrated
  DB; `medtracker-data` R2 bucket exists.

**Phase 1 — Foundations** *(parallel lanes after 0.1)*
- 1.1 Schemas + enums + fixtures (`src/lib/schemas`, all §6 types, Zod; metformin ×3,
  Centrum Silver, blend, tirzepatide, fish oil fixtures). AC: unit tests green; blend
  invariants enforced in schema-level refinements.
- 1.2 Substance registry + section/tier engine (`src/lib/registry`, `src/lib/tiers`).
  AC: §4.1 placement and §4.2 rules 1–7 each covered by tests; Centrum Silver fixture
  yields expected section + tier map; the §4.2 worked example passes (standalone
  D3-2000 gets a Section 2 product row while the vitamin D substance stays `routine`
  at a 3,000 IU total and elevates when a third source crosses the UL); B12-1000
  never elevates.
- 1.3 Design system: DESIGN.md, tokens, `.impeccable.md`, base components incl. print
  token spec + large-type mode, all within the §7.3 palette directive. AC: token'd
  Tailwind config with a pure-white `#FFFFFF` background baseline and **zero warm-tone
  tokens** (no cream/beige/paper/terracotta/amber decorative colors — a grep for
  warm-hue hex values in the token file is part of the check); sample sheet mock in
  `docs/design/`.
- 1.4 DB schema + persistence (Drizzle tables from §6, localStorage↔server hybrid,
  Better Auth with Google + magic links per resolved decision 1). AC: migrations
  committed; round-trip test.

**Phase 2 — List, add, and the Doctor Sheet** *(the MVP core; after 1.x)*
- 2.1 Normalization/autocomplete (`src/lib/normalize` + add flow UI + confirmation
  sheet + regimen step). AC: the four metformin behaviors from §5.1 as e2e tests;
  `glucophage` alias test; unknown-release question flow.
- 2.2 Totals engine (`src/lib/totals`). AC: multi-product vitamin D sum; blend
  "≥ X + unquantified" rendering; units-not-combined case; UL flag with citation text.
- 2.3 Home/list screen (tier-grouped, dual desktop/mobile layout). AC: e2e add→list.
- 2.4 **Doctor Sheet** — screen + print CSS + snapshot storage + large-print variant.
  AC: an 18-product fixture household prints with sections 1–2 complete on page 1 and
  the ingredient sections flowing on to page 2/back; a 6-product household fits one page entirely; sections
  ordered per §5.4; snapshot reproducibility test (validation rule 10).

**Phase 3 — Camera extraction** *(after 2.x proves the sheet)*
- 3.1 `LabelExtractor` interface + Claude client (Anthropic TS SDK: base64 image block +
  `messages.parse()` with the Zod extraction schema) + fixture mode + validation rules
  1–5. AC: all §6 validation tests green with no `ANTHROPIC_API_KEY` set.
- 3.2 Extraction review UI (blend hierarchy, confidence, provenance editing). AC:
  Centrum fixture flows photo→review→list→sheet in e2e.

**Phase 4 — Hardening & release gate** *(runs as a convergence loop, §10.2)*
- Structure: root bead + review/fix formula (`code-review-base` or `mol-review-quorum`
  feeding a `fix-loop-base`-style remediation) + gate, bounded iterations via
  `gc converge create`.
- Review dimensions each iteration: blend hallucinations, release-profile assumptions,
  PHI leakage, misleading clinical language, a11y, print fidelity at 18 products,
  schema drift. Findings become defect beads inside the loop.
- Gate: `pnpm test` + lint + typecheck + Playwright green **and** a clean review pass
  (dry-run with `gc converge test-gate`). Final `gc converge approve` is the human
  release decision; README/docs reconciliation lands before approval.

## 12. MVP acceptance criteria (the Dad test, verbatim targets)

1. Typing `metformin 500` shows the four consumer buckets; never Glucophage/Fortamet/
   osmotic top-level.
2. Adding the Centrum Silver fixture yields a correct hierarchical ingredient record —
   blends never get inferred child amounts.
3. A regimen ("1 tablet every morning") attaches in one compact step, skippable with
   uncertainty preserved.
4. The Doctor Sheet handles a realistic heavy household: for an 18-product fixture,
   sections 1–2 (the complete product list with directions) print on page 1 —
   tirzepatide first, every product visible including a standalone D3 2000 IU row,
   guar gum listed under its product on the back, vitamin D combined across products
   with each product's part and the neutral above-UL note when the total crosses
   4,000 IU.
5. Everything runs with no `ANTHROPIC_API_KEY` via fixtures; extraction (Phase 3)
   reviews correctly when enabled.
6. Sheet and list render with no perceptible delay; autocomplete feels instant.
7. `pnpm test`, lint, typecheck, and Playwright e2e pass locally and in CI.
