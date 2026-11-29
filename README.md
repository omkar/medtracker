# MedTracker

MedTracker keeps an accurate list of a person's prescriptions, over-the-counter
medicines and supplements, and prints it as a one-page summary for their
clinician. It is built for an older adult, or an adult child managing a
parent's medications. It is a reconciliation list and handoff sheet, not an
adherence app: no reminders or check-offs. The product plan is in
[docs/PLAN.md](docs/PLAN.md).

## Walkthrough

<p align="center">
  <a href="docs/media/walkthrough.mp4"><img src="docs/media/walkthrough.webp" width="900" alt="The list of prescriptions and supplements, metformin ER added by search, a supplement filled in from the NIH label database with a database error corrected and its barcode matched to the bottle, then the summary sheet with niacin flagged over the NIH upper limit"></a>
</p>

Adding a prescription, then a supplement filled in from the NIH label database:
a database error in its biotin amount is corrected, the label scan is opened to
check, and the barcode matches it to the bottle. The summary sheet then adds up
niacin from two supplements and flags it over the NIH upper intake level.
Recorded from the app running locally with made-up sample data; the label scan
is a public image from the NIH label database.
[Watch the full-quality video](docs/media/walkthrough.mp4).

## Safety rules

Binding for every change, from [docs/PLAN.md](docs/PLAN.md) and
[docs/CLINICAL_DATA.md](docs/CLINICAL_DATA.md). Most are enforced by tests.

- **Never infer proprietary blend amounts.** Blend members are listed without
  amounts, and extraction rejects any amount not on the label.
- **Unknown stays unknown.** Nothing defaults to "1 a day". A daily total is
  shown only when strength, dose, schedule and serving size are all confirmed;
  otherwise the sheet says why. Ingredients are added up only when they match
  the same substance registry entry. Something taken every other day or a few
  times a week adds up as an average that is worded as one, beside the amount
  on a day it is taken.
- **Identifiers are scrubbed from label photo text.** Patterns such as phone,
  record and prescription numbers are replaced with `[redacted]`. This is a
  safety net, not a guarantee.
- **Images are not kept.** Only the structured result is stored, with an image
  hash and model version.
- **Synthetic test data only.**

**Not medical advice.** MedTracker records and communicates. It does not
diagnose, prescribe or check interactions. Anything it flags is something to
raise with a clinician.

## Running it locally

Needs Node 26 (`.nvmrc`) and pnpm. No API keys are needed: without them the app
keeps the list in browser storage, and `pnpm dev` reads label photos with the
Claude Code signed in on your computer, if there is one (`LABEL_READER=off`
turns that off and leaves only the sample labels).

```bash
corepack enable
pnpm install
pnpm dev            # http://localhost:3000
```

`.env.example` lists the optional settings. A production server refuses to
start without `BETTER_AUTH_SECRET`.

Checks, all offline and run in CI:

```bash
pnpm test           # unit tests
pnpm typecheck
pnpm lint
pnpm build
pnpm test:e2e       # Playwright
```

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, Drizzle with Neon
Postgres (PGlite in tests), Better Auth, the Anthropic SDK for reading label
photos, Vitest and Playwright.

## How it is built

The code is written by Claude Code agents working from written plans, with me
reviewing and merging. [AGENTS.md](AGENTS.md) holds the rules every session
follows. Work was tracked in [Beads](https://github.com/steveyegge/beads)
(exported to `.beads/issues.jsonl`), and [plans/](plans/) holds the MVP plan, its review
and a summary of each piece.

## Data sources

Free U.S. government data. MedTracker is not affiliated with or endorsed by
NLM, NIH or FDA.

- **RxTerms** (NLM): the medication catalog.
- **openFDA NDC Directory** (FDA): separating over-the-counter from
  prescription, and ranking common medicines.
- **NIH Dietary Supplement Label Database**: supplement labels by name, brand
  or barcode. Treated as a starting point, since it has transcription errors.
- **NIH Dietary Reference Intakes**: Daily Values and upper intake levels.

## Status

Working and tested offline: adding medications and supplements by search,
label lookup, barcode or by hand; checking a database label against your own
bottle by its barcode or a photo, with only the lines that differ shown;
editing and deleting; the printable summary sheet with ingredient totals; and
reading label photos with Claude, through an API key or, under `pnpm dev`,
the Claude Code already signed in on your computer.

Not built yet:

- Not deployed. The list lives in browser storage; the database and sign-in
  code is tested but not wired into the screens.
- Saving a fixed snapshot of a sheet.
- Multiple profiles, interaction checking, reminders and share links are out
  of scope for the first version.
- Live photo reading has a size cap and rate limit but has not been tested at
  scale.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). You can read, run, change and
share the code for any noncommercial purpose (personal use, study,
research, a hobby project). Using it to make money, such as selling it or
running it as a paid service, needs a separate license from the author.
