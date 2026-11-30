# MedTracker

Keeps an accurate list of a person's prescriptions, over-the-counter
medicines and supplements, and prints it as a one-page summary to hand a
clinician. It is built for an older adult, or an adult child managing a
parent's medications: a reconciliation list, not a reminder app.

https://github.com/user-attachments/assets/879a6ddc-6765-4b9e-85e5-02668fd03b42

Video not showing? [Watch it here](https://cdn.jsdelivr.net/gh/omkar/medtracker@7b42af6e40f2f8ad1b3690e88c31e92f25ef0d0e/docs/media/walkthrough.mp4).

## What it does

- **Add anything in a few taps.** Prescriptions and over-the-counter
  medicines by search, supplements from the NIH label database by name or
  barcode, or anything by hand.
- **Checks the label against the bottle.** The label database has
  transcription errors, so a supplement can be checked against your own
  bottle by its barcode or a photo, and only the lines that differ are shown
  to fix.
- **Reads label photos with Claude.** Identifiers such as phone and
  prescription numbers are scrubbed from the text, and the photo itself is
  not kept.
- **One-page summary sheet.** Printable, with ingredients added up across
  products and flagged when a daily total is over the NIH upper intake level.
- **Unknown stays unknown.** Nothing defaults to "1 a day", and a total is
  shown only when every fact behind it is confirmed; otherwise the sheet says
  why. Amounts in a proprietary blend are never guessed.

It records and communicates. It is not medical advice and does not check
interactions.

More detail: [How it works](docs/how-it-works.md) · [Product plan](docs/PLAN.md)

## Run it

It needs Node 26 and pnpm. No API keys are needed: the list is kept in
browser storage.

```bash
corepack enable
pnpm install
pnpm dev            # http://localhost:3000
```

## How it's built

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, Drizzle with Postgres,
Better Auth and the Anthropic SDK, tested with Vitest and Playwright. The code
is written by Claude Code agents working from written plans, with me
reviewing and merging. [AGENTS.md](AGENTS.md) holds the rules every session
follows.

CI runs unit tests, type checks, lint, a production build and Playwright on
every pull request, all offline. The clinical rules in
[CLINICAL_DATA.md](docs/CLINICAL_DATA.md) are enforced by tests, so a change
that guesses a blend amount or shows a total built on an unconfirmed fact
fails the build.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). You can read, run, change and
share the code for any noncommercial purpose (personal use, study,
research, a hobby project). Using it to make money, such as selling it or
running it as a paid service, needs a separate license from the author.
