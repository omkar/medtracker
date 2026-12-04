# Clinical data and correction contract

This stage implements the safe record foundation on the existing `/add`, `/extract`, `/home`, and `/sheet` routes. Workspace consolidation, snapshot UI and print redesign, live extraction hardening, and deployment remain separate stages. This contract supersedes the original plan's generated `1/day` default.

## Unknown facts and legacy records

The Zod schemas in `src/lib/schemas` define the persisted contract. Dose quantity, dose unit, schedule, PRN state, timing, and form may be null. Release uses the existing `unknown` value. The release-profile question applies only to oral medications in tablet, capsule or liquid form (`releaseApplies` in `src/lib/forms.ts`); a supplement, a pen, a patch, an inhaler or drops keeps whatever release value it has without being asked about it, flagged for it on the list, or printed with "Release not recorded" on the sheet. Schedules are daily cadences (once to four times a day), schedules with days off (`every_other_day`, `three_times_weekly`, `twice_weekly`, `weekly`, `every_two_weeks`, `monthly`), `as_needed` or `custom_note`; a custom schedule keeps the person's own words in `schedule_note` and never produces a daily multiplier. `strength_text` retains label strengths, including concentrations or compound strengths that do not fit a single numeric amount. The existing structured clinical substance and recursive ingredient amounts remain intact.

`facts_confirmed` and regimen `confirmed` distinguish records created or reviewed with the safe flow from historical records. Missing flags parse as false. The SQL migration generated from `src/db/schema.ts` adds the same false flags to existing rows and makes omitted facts nullable without deleting or rewriting old clinical values. Old daily/tablet/standard values may be generated defaults, so the editor presents them for explicit review and the sheet labels them unconfirmed. The original text, structured strength and directions remain recoverable. Migration is idempotent at the schema boundary; existing localStorage keys remain readable and are upgraded on successful save.

The runnable UI uses `medtracker.products` through `src/components/add/addedProducts.ts`. The separately available workspace persistence APIs use `medtracker:workspace:v1` and Postgres through `src/lib/persistence`. Both validate at their boundaries. Corrupt UI storage blocks writes rather than replacing unreadable data with an empty list.

## Correction and activity

The shared `RecordEditor` supports free-form prescription medications, OTC medications, vitamins and supplements, and correction of identity, strengths, forms, release, ingredients and label evidence, structured clinical substance, exact-product details, and directions. New free-form entries require an explicit product category. Prescribed directions and actual use / notes are separate fields.

On `/add`, search and select a catalog result or choose manual entry for a free-form name. Details and usage are edited in place and save returns directly to the list. On `/extract`, capture opens the shared editor with ingredient evidence and scan flags; uploaded labels have an **Open source label image** link during review. On `/home`, select an item to **Edit details**, **Mark inactive** or **Reactivate**, or **Delete**. Inactive records remain under **Inactive items**. Save or cancel edits before selecting another item.

A record whose facts the person stated themselves (`source: "manual"`, confirmed: typed by hand or picked from the catalog) is still their statement when edited: changes save directly, keep `facts_confirmed`, and a "tablet or capsule" pick narrowed later keeps the tapped form (`isOwnStatement` in `src/components/record/correction.ts`). Identity, strength, ingredient facts, exact-product details, release and scheduled/as-needed changes require confirmation on records whose facts were inherited: extraction drafts and legacy unconfirmed records. For those, all identity corrections, including name, kind, brand, strength, form, release, clinical substance, ingredients and exact-product facts, use one shared submission comparison and mark retained product facts unconfirmed and downgrade exact-product confirmation to candidate. Those facts are confirmed again only when the person reopens the record and saves it, with the editor saying above Save that saving confirms them; it never derives replacement facts. Fields are identity-defining by default; known storage, activity, confirmation and provenance metadata are excluded. A previously unconfirmed record may be reconciled and explicitly confirmed in the same submission. Ordinary notes, source-text and prescriber corrections save directly. A deleted item is removed only after destructive confirmation. An inactive item remains editable and can be reactivated; it is excluded from the current sheet and totals.

## Totals honesty

`src/lib/totals` excludes inactive records and never invents a daily multiplier for missing, unreviewed, PRN or free-text regimens. Exact contributions also require a known label-amount dose unit at the shared schedule boundary. That basis is `Product.serving`: the serving size printed on the Supplement Facts panel (quantity and product unit, "2 capsules"), entered by the person and null for old records. Ingredient amounts are per that serving. A daily total is `amount × (units taken per day ÷ serving quantity)` and exists only when the regimen's dose unit equals the serving unit; one capsule a day of a two-capsule serving contributes half the label amount. Neither a matching form nor source text proves that basis, and a missing serving leaves the contribution unquantified. Unquantifiable contributions remain partial. The sheet lists ingredients in two places, in this order. Section 3, "Ingredients by product", is every product's complete label breakdown in the label's own wording, as what the person takes per day: each entry whose daily factor exists (confirmed facts and dose, definite schedule, serving basis in the dose unit) scales `declared_exact` amounts and declared proprietary-blend totals by that factor and is headed "per day, from 1 capsule once daily (label serving: 2 capsules)". Blend members stay "—", a missing amount prints "amount not stated", and a range or minimum prints as written with "per label serving". A vitamin D amount also prints in its other label unit, "50 mcg (2,000 IU)", by the fixed definition 1 mcg = 40 IU (`SECOND_UNIT` in `src/lib/sheet/model.ts`), so a product that is the only source of vitamin D, and therefore has no combined row, still shows the IU figure a prescriber expects; vitamin A and E are left out because their IU depends on the form. Without a daily factor the entry shows label amounts, headed "per label serving of 2 capsules" and the one reason that applies (`labelAmountsReason` in `src/lib/sheet/model.ts`): the product details or the dose are not confirmed, it is taken as needed, how often it is taken is missing, the schedule is in the person's own words ("no fixed daily amount on this schedule"), or the dose is not counted in label servings; a product with no serving says "serving size not recorded". A label amount is therefore never read as the dose taken, and a missing schedule is never reported as a missing dose. Section 4, "Combined across products" (`combinedAcrossProducts`), lists only registry substances that come from two or more active products, plus any single-product substance whose daily amount reaches its NIH upper intake level. There is no tier filter. Each row shows the per-day total under the honesty rules below and every product's part with the label's wording ("Vitamin D · 1,500 IU (37.5 mcg) · PureHeart K2D: Vitamin D3 (as cholecalciferol) 1,000 IU; …"); a part that cannot be counted says why ("amount not stated", "in a blend, amount not listed", "daily amount unknown until the dose is confirmed"). A nutrient labelled in two units (vitamin D) prints both ("50 mcg (2,000 IU)"). Only active-section registry matches that are not excipients combine (`combinesAcrossProducts`); unmatched names are never added up, because equal label text does not establish shared substance identity. The editor says "Added up with other products that contain it" for a combinable match, names an inactive ingredient as such, and says an unmatched name is never added up. When ingredient detail exists but nothing overlaps, section 4 is one line saying so. The frozen snapshot stores each combined row's display string and its per-product parts so it renders identically after registry updates. Unmatched active ingredients stay in the per-product detail with their label amounts; no registry conversion or daily total is fabricated for them. The ingredient sections are left off the sheet when no product has recorded ingredients.

### Schedules with days off

A product taken less often than every day (every other day, two or three times a week, weekly, every two weeks, monthly; `hasDaysOff` in `src/lib/totals/schedule.ts`) has two true figures, and the sheet never shows one as the other:

- **The average per day**: the amount on a day taken times the share of days it is taken (65 mg every other day is 32.5 mg). This is what adds up with daily products, and it is always worded "on average".
- **The amount on a day taken**: one dose, since a product with days off is taken once on its days. Across products it is the sum of each product's amount on a day it is taken, the most a single day can hold (`peak` on a combined total). It prints only when it is higher than the average: "50.5 mg on average, up to 83 mg on days taken".

Section 3 shows such a product's ingredients as the amount on a day taken, headed "on days taken, from 1 tablet every other day (label serving: 1 tablet)", because that is the number that matches the bottle and the day. In section 4 each product's part says how its average came about ("32.5 mg on average (65 mg every other day)"). The upper intake level is checked against both figures and the note says which one reached it: "Daily average exceeds NIH upper intake level (45 mg)" when the average does, and "Amount on days taken exceeds NIH upper intake level (45 mg); the daily average does not" when only a day taken does. A single product whose day-taken amount alone reaches the level is listed in section 4 for that reason. When no product in a row has days off, the wording is unchanged ("Total exceeds…"). The medication line on the list and sheet gives no "per day" figure for these schedules; it states the dose and the schedule, with "per dose" where a total differs from one unit.

## Verification

Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm test:e2e`. The baseline needs no keys and no Claude login: tests run in fixture mode, and Playwright starts the dev server with `LABEL_READER=off`, so `/api/extract` reads only the named sample labels and an uploaded photo is refused with a plain "not available here" message rather than returned as a sample's contents (see "Label reader"). The populated Postgres migration test is `src/db/safety-migration.test.ts`; local and server correction round-trips live under `src/lib/persistence`. `e2e/safety-model.spec.ts` exercises the desktop and 390 px mobile safety flows and captures screenshots in `test-results`.

## Strength and amount taken

`Product.strength` is an optional structured label strength: numerator amount/unit,
product denominator quantity/unit, and explicit confirmation. It defaults to null
for old records. Neither `strength_text`, a form, an ingredient amount, nor clinical
base/salt `basis` establishes that denominator. The shared `src/lib/dose.ts` summary
multiplies only confirmed product facts and confirmed usage with matching product
units. For example, 500 mg per tablet and an entered 2 tablets yields 1,000 mg per
dose; 100 mg per 5 mL and an entered 5 mL yields 100 mg per dose. For a fixed
schedule it also shows the per-day total so a clinician sees it at a glance: once
daily multiplies by 1, twice daily by 2, 3 times daily by 3 and 4 times daily by 4, so 2 tablets of 5 mg twice daily reads
"2 × 5 mg tablets, twice daily · 20 mg per day". A single pill once daily needs no
total. Schedules with days off (every other day, times a week, weekly, every two weeks, monthly), as-needed, PRN and custom schedules get no per-day figure. It never derives usage from prescribed directions. Ingredient serving
basis and totals rules above are unchanged. Legacy unit strings such as `500mg`
remain preserved and explicitly need review, rather than becoming tablet counts.
Usage entry offers common product units plus an **Other** free-text option for
units such as insulin units, sprays, or grams. Unknown and custom units are
preserved, but they are never treated as compatible with a structured strength
for calculation. A vial or a hand-filled syringe (`doseIsAmount` in
`src/lib/forms.ts`) has no fixed per-unit amount, so its dose is stated as the
amount of drug drawn up ("3.75 mg each time", `AMOUNT_DOSE_UNITS`): the summary
reads "3.75 mg once a week" with no strength to review, a label concentration
is extra detail, and no mL figure is derived from it.

The `/add` page now uses one shared entry form: catalog selection fills identity
in place, supported ambiguous release choices appear inline, and manual entry
accepts an explicit name/category. Save returns directly to `/home`, announces the
addition and focuses its row. There is no routine confirmation or success screen.
Extraction opens that same editor with its ingredient evidence and scan flags after
capture. Directions, timing and notes are optional details, with prescribed text
kept separate from actual usage. Existing clinical correction and reconciliation
confirmation remains in place. `e2e/dose-clarity.spec.ts` covers tablet and liquid
entry on desktop and 390 px mobile, direct return, persistence and save failures.

The explicit question **Strength of one tablet/capsule** records the user's
per-unit assertion when they enter an amount and unit; it does not infer a strength
from form. Liquids ask for the label concentration and its mL quantity without a
default denominator. Routine new entry has no generic checked-label checkbox.
A fresh entry on `/add` is the person's own statement of their label: a
catalog or registry pick is a starting point they fill in, so renaming it,
changing its form or typing amounts never unconfirms the new record
(`prepareEntryProduct`). An extraction or label-database draft arrives
unconfirmed. There is no review checkbox: for an extraction the editor says
"Saving confirms the name, strength and amounts match your label." above Save,
beside the label notice, and saving confirms the facts. The same holds when an
unconfirmed record is reopened and saved. A label-database draft is saved the
same way, so its amounts count in totals, but whether that label is the
printing in the person's hand is a separate fact that saving never asserts
(see "Checking a label against the bottle"). Existing records always go
through the shared correction comparison above.
The number typed in search is carried into a catalog row's name and tapped for
the person only when RxTerms lists that strength for that form ("minoxidil 2.5"
names the 2.5 mg tablet, not the topical foam; "synthroid 50" reads as the
50 mcg the catalog has). A number no form is sold in is dropped, because it may
be the dose rather than the per-unit strength (two 5 mg tablets typed as "10").
The strength question lists every strength RxTerms records for that release and
form (`strengthChoices`); tapping one is the person's per-unit assertion, the
same as typing it, and "Not listed? Type the strength" keeps manual entry. A
typed amount without a unit is refused at save rather than stored half-recorded.
An existing catalog pick keeps its one-tap strengths when edited
(`catalogSuggestionFor`). Catalog strengths below a milligram read in
micrograms ("50 mcg"), vials read as their label does ("2.5 mg in 0.5 mL vial"),
and bulk concentrations are left out where a labelled vial exists. A "tablet or capsule" pick
narrows to the tapped form without becoming an identity correction. Injected,
inhaled, transdermal and other non-oral catalog products carry their own form
word (pen, prefilled syringe, vial, patch, inhaler, nasal spray, eye drops, …)
and their strength choices read as the amount in one device ("140 mg in 1 mL
pen", "21 mg/24 hr patch"); the product units a person counts are the shared
`TAKEN_UNIT_VALUES`. A confirmed per-unit strength is spliced into the display
name on the list and sheet ("Minoxidil 2.5 mg tablet"); the stored label name
is unchanged. Typed ingredient names are matched to the registry only by exact
name or alias (`matchIngredientName`), and an amount typed with its unit is
recorded as declared on the label; anything rarer is set under "More". Complex and multi-ingredient labels remain under Other label
details and Ingredients; no single product strength is assumed for supplements.
The optional worked example never fills the user's fields. Product detail and
correction summaries use the same structured-strength display, falling back to
preserved label text only when no complete structured strength is available.

## Supplement label database

The add screen also searches the NIH Dietary Supplement Label Database (DSLD, public domain, keyless API) by name, brand, or barcode, and can read a barcode with the camera in the browser (`src/components/add/BarcodeScanner.tsx`; frames never leave the device). `src/lib/labels/toProduct.ts` maps a label to an unsaved record with `source: "label_database"`, `facts_confirmed: false`, the label serving, and per-serving amounts with `provenance.method: "label_database"` and the database's own text in `source_text`. DSLD is a transcription and has errors, so every amount with a % DV is cross-checked against the registry DV (`src/lib/labels/unitCheck.ts`): a clean mcg/mg/g slip is corrected and stated on the review screen (Hair/Skin/Nails Ultra's biotin, keyed as 6,000 mg with 20,000% of a 30 mcg DV, becomes 6,000 mcg), and any other disagreement is shown for the person to check. A nested form of the same nutrient (folate as L-5-MTHF) folds into its parent's text, never a second line that would add up twice; parts of a complex with declared amounts become their own lines; members of a blend without amounts stay blend members with null amounts. The review notice, and the saved product, show DSLD's thumbnail of the printed label; it opens the full-size scan in the app's own viewer (`src/components/labels/LabelViewer.tsx`), a window only as tall as the label needs so the page stays in sight behind it. The picture turns in quarter steps and zooms, because a flattened wrap-around label often has its facts panel sideways, and each label reopens turned, zoomed and placed as it was left (browser storage, `medtracker.labelView`). DSLD publishes the scan only as a PDF that browsers may not embed, so `/api/labels/[id]/image` lifts the stored JPEG out of it unchanged (`src/lib/labels/scan.ts`); scans from before 2017 have no stored JPEG and the viewer links to the PDF instead. Lookups share Next's data cache for a day; `LABEL_DATABASE=fixtures` answers from `src/lib/labels/fixtures` (e2e and offline runs).

## Checking a label against the bottle

A database label is one printing of a product. The same name is reprinted with different amounts, added or dropped lines and a different serving size, so a pick by name says nothing about the bottle in the person's hand. `Product.bottle_check` records whether anyone compared the two: `null` (not checked) or `{ method, checked_at }` with `method` one of `barcode`, `photo` or `by_eye`. It applies only to a product with a `label_reference`; a product typed by hand or read from the person's own photo has no database label to differ from (`needsBottleCheck` in `src/lib/labels/bottle.ts`). It is separate from `facts_confirmed`: an unchecked label's amounts are still recorded and added up, and every place that shows them says where they came from. The list row and details read "From a 2022 database label, not checked against your bottle", the item counts among the details to confirm, and the sheet prints "from a 2022 database label, not checked against the bottle" beside the product's name in the product and ingredient sections. A record saved before this field existed reads as not checked. `bottle_check` is confirmation metadata, not identity: setting it is never an identity correction.

The check lives in one panel at the top of the editor (`src/components/labels/BottleCheck.tsx`), quickest way first:

1. **Barcode.** A label opened by scanning or typing its own barcode is marked `barcode` as it opens (`labelToDraft` compares with `sameUpc`). After a pick by name, the panel asks for the barcode on the bottle and `/api/labels/[id]/barcode` answers `match`, `different` (with the labels that do carry it, offered in its place while adding) or `unknown`. A matching barcode still shows the date the database entered the label, because a barcode can outlive a reformulation.
2. **Photos.** With no matching barcode the panel says "We don't have your exact bottle" and asks for up to four photos of the Supplement Facts panel. Each is read by `/api/extract`, and `src/lib/labels/compare.ts` lines the reads up with the label and reports only what differs: a different amount, a line only the bottle has, a different serving size, and differences in the other-ingredients list. Each difference is shown beside a crop of the person's own photo of that line and starts on the bottle's side; one tap keeps the label's side instead. The other-ingredients lists are compared name by name, ignoring wording in brackets and plurals ("Ascorbic Acid (Vit. C)" is "Ascorbic Acid (Vitamin C)"), and what differs is two separate questions: names on the bottle that the label lacks start as added, and names on the label that no photo shows start as kept. That list is small print that wraps around the bottle, so a photo usually cuts part of it off, and keeping a name is the safer mistake than dropping one; the person can still say the names are gone from their bottle. Lines pair by exact name, then registry substance, then one name containing the other's words when exactly one line could be meant; amounts compare after unit conversion (metric mass, and the registry's own factors such as vitamin D IU to mcg) and only within the same basis. Three things are never decided for the person: a label line that is in no photo is asked about as a group with no default, because it may be gone from the bottle or only out of frame, and the check cannot finish until it is answered; an amount the photo could not show (unreadable, or read below 0.6 confidence) stays as the label has it and is listed for the person to check; and a blend member's amount is never filled in from either side. Applying marks the product `photo`. Undoing a photo check in the same visit restores the label's facts with it, so an unchecked product never carries amounts its label does not have; a product reopened later is checked again instead.
3. **By eye.** "I compared it with my bottle myself" is its own explicit step and marks `by_eye`. Saving alone never does.

Lines the person settled beside their own photo are not asked about a second time: on a saved product the photo check becomes the editor's comparison baseline, so saving goes straight through instead of raising the "Confirm clinical changes" dialog for the same lines. Any other edit still does.

Photos are downsized in the browser (2,200 px, JPEG), held in memory while the panel is open, sent once to be read and never stored by the app; only the structured read comes back, and the saved product keeps amounts and provenance text, never image data (PLAN §8).

## Label reader

`/api/extract` reads a label photo with whichever reader is live (`labelReaderMode` in `src/lib/extraction/index.ts`). All model-backed readers share one prompt and one parser (`src/lib/extraction/prompt.ts`): the reply is coerced as untrusted input, registry matches come from this app's exact name-or-alias lookup rather than the model, and the result passes the same §6 validation as every other extraction.

- `api`: the Anthropic API, whenever `ANTHROPIC_API_KEY` is set. The only reader a deployed server can use.
- `claude-code`: the Claude Code CLI signed in on the same computer, so a developer can use the photo flows with the Claude login they already have and no key. It is the default under `next dev`; `LABEL_READER=claude-code` asks for it elsewhere, `LABEL_READER=off` turns it off, and a production build never uses it. The app holds no credential: it starts `claude -p` with no tools, no MCP servers, no slash commands and no session file, from a scratch directory, and sends the photo on standard input (`src/lib/extraction/claudeCodeExtractor.ts`). `CLAUDE_CODE_BIN` names a CLI that is not on `PATH`.
- `fixtures`: neither. Only the named sample labels are read, and an uploaded photo is refused rather than answered with a sample's contents.

Live reads are limited to 30 per client per ten minutes and 100 in total per hour (`src/lib/extraction/requestGuard.ts`); a bottle check may take four photos.
