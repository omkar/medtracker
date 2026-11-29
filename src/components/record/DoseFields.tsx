"use client";

import { Fragment, useState } from "react";
import { STRENGTH_UNIT_VALUES, type Product, type ProductStrength, type Regimen, type ScheduleKind } from "@/lib/schemas";
import { AMOUNT_DOSE_UNITS, doseSummary, isAmountDoseUnit, knownTakenUnit, SCHEDULE_LABEL, TAKEN_UNITS } from "@/lib/dose";
import { doseIsAmount, formUnit, pluralUnit } from "@/lib/forms";
import type { StrengthChoice } from "@/lib/normalize";

/** Reader-friendly labels for the few unit codes that are not plain words. */
export const UNIT_LABEL: Record<string, string> = { billion_cfu: "billion CFU", percent_dv: "% DV", units: "units (insulin units)" };
export const unitLabel = (unit: string) => UNIT_LABEL[unit] ?? unit;
const control = "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const field = "flex min-w-0 flex-col gap-2 text-sm font-medium";
/** The one style for every "more" disclosure in the editor: quiet, blue, a full tap target. */
export const disclosure = "min-h-11 cursor-pointer py-2 text-sm font-medium text-primary";
const chip = (on: boolean) => "min-h-11 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  (on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-hover");
/**
 * Frequency buttons: a compact times-a-day bar, the same bar for times a week,
 * then the other schedules. Each is one tap, and each is a schedule the totals
 * can count, so "every other day" never has to be typed as a note.
 */
const TIMES_A_DAY: ReadonlyArray<readonly [ScheduleKind, string]> =
  [["daily", "1×"], ["twice_daily", "2×"], ["three_times_daily", "3×"], ["four_times_daily", "4×"]];
const TIMES_A_WEEK: ReadonlyArray<readonly [ScheduleKind, string]> =
  [["weekly", "1×"], ["twice_weekly", "2×"], ["three_times_weekly", "3×"]];
const OTHER_SCHEDULES: ReadonlyArray<readonly [ScheduleKind, string]> =
  [["every_other_day", "Every other day"], ["every_two_weeks", "Every 2 weeks"], ["monthly", "Once a month"], ["as_needed", "As needed"], ["custom_note", "Other"]];
/** One-tap counts; anything else goes in the box beside them. */
const QUICK_COUNTS: ReadonlyArray<readonly [number, string]> = [[0.5, "½"], [1, "1"], [2, "2"], [3, "3"]];

export { formUnit };

function NumberField({ label, value, onChange, placeholder = "Not sure" }: {
  label: string; value: number | null; onChange: (value: number | null) => void; placeholder?: string;
}) {
  return <input aria-label={label} className={control} type="number" min="0" step="any"
    inputMode="decimal" placeholder={placeholder} value={value ?? ""}
    onChange={e => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
}

/** "Strength of one tablet" / "Amount in one pen" / "Concentration on the label". */
function strengthQuestion(unit: string | null): string {
  if (unit === null || unit === "mL") return "Concentration on the label";
  if (unit === "tablet" || unit === "caplet" || unit === "capsule" || unit === "softgel" || unit === "gummy" || unit === "lozenge") return `Strength of one ${unit}`;
  return `Amount in one ${unit}`;
}

export function StrengthFields({ product, onChange, suggested = null, choices = [], compact = true }: {
  product: Product; onChange: (patch: Partial<Product>) => void;
  /** Strength typed in the search; shown as a one-tap fill while the amount is blank. */
  suggested?: { value: number; unit: string } | null;
  /** Strengths this medication is sold in; the person taps the one on their label. */
  choices?: readonly StrengthChoice[];
  /** Show a confirmed strength as one line with "Change strength" (editing); a fresh entry keeps the chips. */
  compact?: boolean;
}) {
  const [complex, setComplex] = useState(false);
  const [editVerified, setEditVerified] = useState(!compact || !product.strength?.confirmed);
  const unit = formUnit(product.form);
  const strength: ProductStrength = product.strength ?? {
    amount: { value: null, unit: null }, per_quantity: null, per_unit: null, confirmed: false,
  };
  const singleUnit = unit !== null && unit !== "mL";
  const simple = product.kind !== "supplement" && unit !== null &&
    (strength.per_unit === null || strength.per_unit === unit) &&
    (!singleUnit || strength.per_quantity === null || strength.per_quantity === 1);
  const label = strengthQuestion(unit);
  // A catalog pick listed as "tablet or capsule": the person says which first.
  // A supplement asks this at the top of its label section instead.
  const formOptions = product.kind !== "supplement" && product.form?.includes(" or ") ? product.form.split(" or ") : null;
  function narrow(form: string) {
    const from = product.form!;
    onChange({ form, label_name: product.label_name.replace(from, form),
      consumer_medication_bucket: { ...product.consumer_medication_bucket,
        display_name: product.consumer_medication_bucket.display_name.replace(from, form) } });
  }
  function patch(change: Partial<ProductStrength>) {
    const next = { ...strength, ...change };
    if (simple && !complex) {
      next.per_unit = unit;
      if (singleUnit) next.per_quantity = 1;
    }
    next.confirmed = next.amount.value !== null && next.amount.unit !== null &&
      next.per_quantity !== null && next.per_unit !== null;
    onChange({ strength: next });
  }
  const amountFields = (title: string) => <div className={field}>
    <span>{title}</span>
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 sm:max-w-sm">
      <NumberField label={title} value={strength.amount.value}
        onChange={value => patch({ amount: { ...strength.amount, value } })} />
      <select aria-label="Strength unit" className={control} value={strength.amount.unit ?? ""}
        onChange={e => patch({ amount: { ...strength.amount, unit: (e.target.value || null) as ProductStrength["amount"]["unit"] } })}>
        <option value="">Unit</option>
        {STRENGTH_UNIT_VALUES.map(value => <option key={value} value={value}>{unitLabel(value)}</option>)}
      </select>
    </div>
  </div>;
  if (product.facts_confirmed && strength.confirmed && strength.amount.value !== null &&
      strength.amount.unit !== null && strength.per_quantity !== null && strength.per_unit !== null && !editVerified) {
    return <div className="flex items-center justify-between gap-3">
      <p className="text-sm">{strength.amount.value.toLocaleString("en-US")} {strength.amount.unit} per {strength.per_quantity === 1 ? "" : strength.per_quantity + " "}{strength.per_unit}</p>
      <button type="button" className="min-h-11 px-2 text-sm text-primary" onClick={() => setEditVerified(true)}>Change strength</button>
    </div>;
  }
  const offerChoices = choices.length > 0 && !complex;
  const choiceUnits = [...new Set(choices.map(choice => choice.per_unit))];
  const picked = (choice: StrengthChoice) => strength.amount.value === choice.value &&
    strength.amount.unit === choice.unit && strength.per_quantity === choice.per_quantity && product.form === choice.form;
  const typedOwn = strength.amount.value !== null && !choices.some(picked);
  function pick(choice: StrengthChoice) {
    // A merged form ("tablet or capsule") becomes the one tapped, name included.
    const name = product.form && product.form.includes(" or ")
      ? { label_name: product.label_name.replace(product.form, choice.form),
          consumer_medication_bucket: { ...product.consumer_medication_bucket,
            display_name: product.consumer_medication_bucket.display_name.replace(product.form, choice.form) } }
      : {};
    onChange({ ...name, form: choice.form, strength: {
      amount: { value: choice.value, unit: choice.unit },
      per_quantity: choice.per_quantity,
      per_unit: choice.per_unit,
      confirmed: true,
    } });
  }
  const example = <details>
        <summary className={disclosure}>Show me an example</summary>
        <div className="rounded-md bg-surface-hover p-4 text-sm" data-testid="strength-example">
          <p className="mb-2 font-semibold">EXAMPLE ONLY · NOT YOUR ENTRY</p>
          <p>Two 500 mg tablets contain 1,000 mg in total.</p>
          <p className="mt-2">Strength: 500 mg per tablet. Amount: 2 tablets. Frequency: once daily.</p>
          <p className="mt-2 text-muted-foreground">This example does not change your entry.</p>
        </div>
      </details>;
  const labelDetails = <div className="flex min-w-0 flex-col gap-4 py-2">
        <label className={field}>Strength as written on label
          <input className={control} value={product.strength_text ?? ""}
            placeholder="Keep complex label text here"
            onChange={e => onChange({ strength_text: e.target.value || null, strength: product.strength ? { ...strength, confirmed: false } : null })} />
        </label>
        {(unit === null || unit === "tablet" || unit === "capsule") && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5" checked={complex}
            onChange={e => setComplex(e.target.checked)} />
          Record an explicit single-ingredient strength with a different label quantity
        </label>}
        {complex && <>
          {amountFields("Ingredient strength on label")}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className={field}>In this many product units
              <NumberField label="In this many product units" value={strength.per_quantity}
                onChange={per_quantity => patch({ per_quantity })} />
            </label>
            <label className={field}>Product unit for strength
              <select aria-label="Product unit for strength" className={control} value={strength.per_unit ?? ""}
                onChange={e => patch({ per_unit: (e.target.value || null) as ProductStrength["per_unit"] })}>
                <option value="">Not sure</option>
                {TAKEN_UNITS.map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
          </div>
        </>}
      </div>;
  // A catalog pick has one "Not listed?" disclosure holding everything else the label may say.
  const mergedDetails = offerChoices && (simple || !!formOptions);
  return <div className="flex min-w-0 flex-col gap-3">
    {formOptions && !offerChoices && <div className={field} role="group" aria-label="Which form do you have?">
      <span>Which do you have?</span>
      <div className="flex flex-wrap gap-1.5">
        {formOptions.map(form => <button key={form} type="button" className={chip(false)} onClick={() => narrow(form)}>{form}</button>)}
      </div>
    </div>}
    {offerChoices && <div className="flex min-w-0 flex-col gap-2" role="group" aria-label="Strengths this comes in">
      <div className="flex flex-wrap gap-1.5">
        {choices.map(choice => <button key={choice.label} type="button" data-testid="strength-choice"
          aria-pressed={picked(choice)}
          className={"min-h-11 rounded-full border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
            (picked(choice) ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-hover")}
          onClick={() => pick(choice)}>
          {choice.label}
        </button>)}
      </div>
    </div>}
    {offerChoices && choiceUnits.every(u => u === "tablet" || u === "capsule") && example}
    {mergedDetails && <details open={typedOwn} onToggle={e => { if (!e.currentTarget.open) setComplex(false); }}>
      <summary className={disclosure}>Not listed? Type the strength</summary>
      <div className="flex min-w-0 flex-col gap-3">
        {doseIsAmount(product.form) && <p className="text-sm font-normal text-muted-foreground">Compounded or not on the label? Leave blank.</p>}
        {formOptions && <div className={field} role="group" aria-label="Which form do you have?">
          <span>Which do you have?</span>
          <div className="flex flex-wrap gap-1.5">
            {formOptions.map(form => <button key={form} type="button" className={chip(false)} onClick={() => narrow(form)}>{form}</button>)}
          </div>
        </div>}
        {simple && !complex && amountFields(label)}
        {unit === "mL" && !complex && <label className={`${field} max-w-sm`}>
          In this many mL
          <NumberField label="In this many mL" value={strength.per_quantity}
            onChange={per_quantity => patch({ per_quantity })} />
        </label>}
        {labelDetails}
      </div>
    </details>}
    {simple && !complex && !offerChoices && <>
      {amountFields(label)}
      {suggested && strength.amount.value === null && (STRENGTH_UNIT_VALUES as readonly string[]).includes(suggested.unit) &&
        <button type="button" className="min-h-11 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => patch({ amount: { value: suggested.value, unit: suggested.unit as ProductStrength["amount"]["unit"] } })}>
          Use {suggested.value.toLocaleString("en-US")} {suggested.unit} from your search
        </button>}
      {unit === "mL" ? <label className={`${field} max-w-sm`}>
        In this many mL
        <NumberField label="In this many mL" value={strength.per_quantity}
          onChange={per_quantity => patch({ per_quantity })} />
      </label> : null}
      {(unit === "tablet" || unit === "capsule") && example}
    </>}
    {!mergedDetails && <details onToggle={e => { if (!e.currentTarget.open) setComplex(false); }}>
      <summary className={disclosure}>Other label details</summary>
      {labelDetails}
    </details>}
  </div>;
}

/**
 * The label serving the ingredient amounts refer to ("Serving size: 2
 * capsules"). Copied from the Supplement Facts panel, never assumed from the
 * form; without it the daily totals stay unquantified.
 */
export function ServingFields({ product, onChange }: {
  product: Product; onChange: (patch: Partial<Product>) => void;
}) {
  const unit = product.serving?.unit ?? formUnit(product.form);
  const quantity = product.serving?.quantity ?? null;
  const set = (change: Partial<NonNullable<Product["serving"]>>) =>
    onChange({ serving: { quantity, unit, ...change } });
  const counts = QUICK_COUNTS.filter(([count]) => count >= 1);
  return <div className={field} data-testid="serving-size">
    <span id="serving-size-label">Serving size on the label</span>
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {counts.map(([count, text]) => <button key={count} type="button" data-testid="serving-choice"
        aria-pressed={quantity === count} aria-label={`${text} ${unit ? pluralUnit(unit, count) : ""}`.trim()}
        className={chip(quantity === count) + " min-w-11 text-base"}
        onClick={() => set({ quantity: quantity === count ? null : count })}>{text}</button>)}
      <input aria-label="Serving size on the label" data-testid="serving-quantity" className={control.replace("w-full", "w-24 flex-none")} type="number" min="0" step="any"
        inputMode="decimal" placeholder="Other" value={quantity !== null && !counts.some(([count]) => count === quantity) ? quantity : ""}
        onChange={e => set({ quantity: e.target.value === "" ? null : Number(e.target.value) })} />
      <select aria-label="Serving unit" className={control.replace("w-full", "w-32 flex-none")} value={unit ?? ""}
        onChange={e => set({ unit: e.target.value || null })}>
        <option value="">Unit</option>
        {TAKEN_UNITS.map(value => <option key={value}>{value}</option>)}
      </select>
    </div>
  </div>;
}

export function UsageFields({ product, regimen, onChange }: {
  product: Product; regimen: Regimen; onChange: (patch: Partial<Regimen>) => void;
}) {
  const [otherUnit, setOtherUnit] = useState(
    regimen.dose_unit && !knownTakenUnit(regimen.dose_unit) ? regimen.dose_unit : "",
  );
  const [otherUnitSelected, setOtherUnitSelected] = useState(
    regimen.dose_unit !== null && !knownTakenUnit(regimen.dose_unit),
  );
  // A vial or a syringe: the dose is the amount drawn up ("3.75 mg"), so the
  // question is how much, with the drug's unit beside it.
  const amountForm = doseIsAmount(product.form);
  const unit = otherUnitSelected
    ? otherUnit || null
    : regimen.dose_unit ?? (regimen.dose_quantity === null ? amountForm ? "mg" : formUnit(product.form) : null);
  const matchingForm = !amountForm && unit !== null && unit === formUnit(product.form);
  const label = amountForm ? "How much each time?" : matchingForm ? unit === "mL" ? "How many mL each time?" : `How many ${pluralUnit(unit, 2)} each time?` : "Amount each time";
  const unitSelector = <label className={field}>Unit taken
    <select aria-label="Unit taken" className={control} value={otherUnitSelected ? "other" : regimen.dose_unit ?? ""}
      onChange={e => {
        const other = e.target.value === "other";
        setOtherUnitSelected(other);
        onChange({ dose_unit: other ? otherUnit || null : e.target.value || null });
      }}>
      <option value="">Not sure</option>
      {TAKEN_UNITS.map(value => <option key={value}>{value}</option>)}
      <option value="other">Other</option>
    </select>
    {otherUnitSelected && <input aria-label="Other unit taken" className={control} value={otherUnit}
      placeholder="For example: insulin units, sprays, grams"
      onChange={e => {
        setOtherUnit(e.target.value);
        onChange({ dose_unit: e.target.value || null });
      }} />}
  </label>;
  const counted = matchingForm && unit !== "mL";
  const quickCounts = QUICK_COUNTS.filter(([count]) => count >= 1 || unit === "tablet");
  // The box holds only what was typed, so a tapped count is not shown twice.
  const [typed, setTyped] = useState<string | null>(null);
  const quick = counted && quickCounts.some(([count]) => count === regimen.dose_quantity);
  const setSchedule = (schedule: Regimen["schedule"]) =>
    onChange({ schedule, prn: schedule ? schedule === "as_needed" : null, schedule_note: schedule === "custom_note" ? regimen.schedule_note : null });
  const scheduleFields = <div className={field}>
      <span>How often?</span>
      <div role="group" aria-label="How often?" data-testid="regimen-schedule" data-value={regimen.schedule ?? ""}
        className="flex min-w-0 flex-col gap-2">
        {/* The two bars share a grid of four segment columns, so a week's segments line up under a day's and each label follows its bar. */}
        <div className="grid min-w-0 grid-cols-[repeat(4,minmax(0,1fr))_auto] items-center gap-y-2">
          {([[TIMES_A_DAY, "a day", "col-span-4", ""], [TIMES_A_WEEK, "a week", "col-span-3", "col-span-2"]] as const).map(([options, per, bar, label]) => <Fragment key={per}>
            <div className={`flex min-w-0 overflow-hidden rounded-full border border-border-strong ${bar}`}>
              {options.map(([value, text], i) => <button key={value} type="button" aria-label={SCHEDULE_LABEL[value]}
                aria-pressed={regimen.schedule === value}
                className={"min-h-11 flex-1 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring " +
                  (i > 0 ? "border-l border-border-strong " : "") +
                  (regimen.schedule === value ? "bg-primary text-primary-foreground" : "hover:bg-surface-hover")}
                onClick={() => setSchedule(regimen.schedule === value ? null : value)}>{text}</button>)}
            </div>
            <span className={`pl-3 font-normal ${label}`}>{per}</span>
          </Fragment>)}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          {OTHER_SCHEDULES.map(([value, text]) => <button key={value} type="button" aria-label={SCHEDULE_LABEL[value]}
            aria-pressed={regimen.schedule === value} className={chip(regimen.schedule === value)}
            onClick={() => setSchedule(regimen.schedule === value ? null : value)}>{text}</button>)}
        </div>
        {regimen.schedule === "custom_note" && <input aria-label="Describe the schedule" className={control + " sm:max-w-sm"}
          placeholder="For example: every 3 days, or Mon/Wed/Fri" value={regimen.schedule_note ?? ""}
          onChange={e => onChange({ schedule_note: e.target.value || null })} />}
      </div>

    </div>;
  if (amountForm) {
    const unitValue = isAmountDoseUnit(unit) || unit === "mL" ? unit! : unit ? "other" : "";
    return <div className="flex min-w-0 flex-col gap-4">
      <div className={field}>
        <span id="regimen-dose-label">{label}</span>
        <div className="grid grid-cols-[minmax(0,1fr)_9rem] gap-2 sm:max-w-sm">
          <input aria-label={label} data-testid="regimen-dose" className={control} type="number" min="0" step="any"
            inputMode="decimal" placeholder="Not sure" value={regimen.dose_quantity ?? ""}
            onChange={e => onChange({ dose_quantity: e.target.value === "" ? null : Number(e.target.value), dose_unit: unit })} />
          <select aria-label="Unit taken" className={control} value={unitValue}
            onChange={e => {
              const other = e.target.value === "other";
              setOtherUnitSelected(other);
              onChange({ dose_unit: other ? otherUnit || null : e.target.value || null });
            }}>
            {AMOUNT_DOSE_UNITS.map(value => <option key={value} value={value}>{unitLabel(value)}</option>)}
            <option value="other">Other</option>
          </select>
        </div>
        {otherUnitSelected && <input aria-label="Other unit taken" className={control + " sm:max-w-sm"} value={otherUnit}
          placeholder="For example: syringes, drops"
          onChange={e => { setOtherUnit(e.target.value); onChange({ dose_unit: e.target.value || null }); }} />}
      </div>
      {scheduleFields}
    </div>;
  }
  return <div className="flex min-w-0 flex-col gap-4">
    <div className={field}>
      <span id="regimen-dose-label">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {counted && quickCounts.map(([count, text]) => <button key={count} type="button" data-testid="dose-choice"
          aria-pressed={regimen.dose_quantity === count} aria-label={`${text === "½" ? "Half" : text} ${pluralUnit(unit, count)}`}
          className={chip(regimen.dose_quantity === count) + " min-w-11 text-base"}
          onClick={() => { setTyped(null); onChange({ dose_quantity: regimen.dose_quantity === count ? null : count, dose_unit: unit }); }}>{text}</button>)}
        <input aria-label={label} data-testid="regimen-dose" className={counted ? control.replace("w-full", "w-24 flex-none") : control + " max-w-40"} type="number" min="0" step="any"
          inputMode="decimal" placeholder={counted ? "Other" : "Not sure"} value={typed ?? (quick ? "" : regimen.dose_quantity ?? "")}
          onChange={e => { setTyped(e.target.value); onChange({ dose_quantity: e.target.value === "" ? null : Number(e.target.value), dose_unit: unit }); }} />
      </div>
    </div>
    {scheduleFields}
    {matchingForm ? <details><summary className={disclosure}>Other amount/unit</summary>{unitSelector}</details> : unitSelector}
  </div>;
}

export function DoseSummary({ product, regimen }: { product: Product; regimen: Regimen }) {
  const [usage, ...strength] = doseSummary(product, regimen).split(" · ");
  const perDay = strength.find(part => part.endsWith(" per day"));
  return <div role="status" data-testid="dose-summary" className="border-l-2 border-primary pl-3 leading-relaxed">
    <p>{usage}</p>{strength.some(part => part !== perDay) ? <p className="mt-1 text-sm text-muted-foreground">{strength.filter(part => part !== perDay).join(" · ")}</p> : null}
    {perDay ? <p className="mt-1 font-medium">Total: {perDay}</p> : null}
  </div>;
}
