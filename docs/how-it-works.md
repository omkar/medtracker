# How it works

The detail behind the [README](../README.md): the safety rules every change
follows, where the data comes from, how to run the checks, and what is and
isn't built yet.

## Safety rules

Binding for every change, from [PLAN.md](PLAN.md) and
[CLINICAL_DATA.md](CLINICAL_DATA.md). Most are enforced by tests.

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

## Data sources

Free U.S. government data. MedTracker is not affiliated with or endorsed by
NLM, NIH or FDA.

- **RxTerms** (NLM): the medication catalog.
- **openFDA NDC Directory** (FDA): separating over-the-counter from
  prescription, and ranking common medicines.
- **NIH Dietary Supplement Label Database**: supplement labels by name, brand
  or barcode. Treated as a starting point, since it has transcription errors.
- **NIH Dietary Reference Intakes**: Daily Values and upper intake levels.

## Running it

No API keys are needed: without them the app keeps the list in browser
storage, and `pnpm dev` reads label photos with the Claude Code signed in on
your computer, if there is one (`LABEL_READER=off` turns that off and leaves
only the sample labels). `.env.example` lists the optional settings. A
production server refuses to start without `BETTER_AUTH_SECRET`.

Checks, all offline and run in CI:

```bash
pnpm test           # unit tests
pnpm typecheck
pnpm lint
pnpm build
pnpm test:e2e       # Playwright
```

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

## How the work was planned

Work was tracked in [Beads](https://github.com/steveyegge/beads) (exported to
`.beads/issues.jsonl`), and [plans/](../plans/) holds the MVP plan, its review
and a summary of each piece.
