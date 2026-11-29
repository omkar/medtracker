import type { Regimen } from "../schemas/regimen";
import type { ScheduleKind } from "../schemas/enums";

/**
 * Regimen weighting for the totals engine (docs/CLINICAL_DATA.md).
 *
 * A daily total is regimen-weighted: doses/day × the per-dose label amount. Only
 * schedules with a definite daily cadence produce a number. `as_needed` (PRN)
 * and `custom_note` have no deterministic daily frequency, so they return
 * `null` - the totals engine then treats that product's contribution as
 * *unquantified* rather than inventing a daily amount.
 *
 * A schedule with days off (every other day, a few times a week, weekly,
 * monthly) has two honest figures: the average per day, and the amount on a
 * day it is taken. Both are computed here; neither is ever shown as the other.
 */

/** Definite doses-per-administration-window multiplier, or null when uncertain. */
export function timesPerDay(schedule: ScheduleKind | null): number | null {
  switch (schedule) {
    case "daily":
      return 1;
    case "twice_daily":
      return 2;
    case "three_times_daily":
      return 3;
    case "four_times_daily":
      return 4;
    case "every_other_day":
      return 1 / 2;
    case "three_times_weekly":
      return 3 / 7;
    case "twice_weekly":
      return 2 / 7;
    case "weekly":
      return 1 / 7;
    case "every_two_weeks":
      return 1 / 14;
    case "monthly":
      return 1 / 30;
    case "as_needed":
    case "custom_note":
      return null;
    default:
      return null;
  }
}

/**
 * Doses on a day the product is taken. A schedule of once a day or more takes
 * every dose every day; anything less often is one dose on the days it is
 * taken and none in between.
 */
export function timesOnDayTaken(schedule: ScheduleKind | null): number | null {
  const perDay = timesPerDay(schedule);
  if (perDay === null) return null;
  return perDay >= 1 ? perDay : 1;
}

/** True for a definite schedule with days off, whose per-day figure is an average. */
export function hasDaysOff(schedule: ScheduleKind | null): boolean {
  const perDay = timesPerDay(schedule);
  return perDay !== null && perDay < 1;
}

type Cadence = (schedule: ScheduleKind | null) => number | null;

function unitsTaken(regimen: Regimen, labelAmountDoseUnit: string | null, cadence: Cadence): number | null {
  if (!labelAmountDoseUnit?.trim() || labelAmountDoseUnit !== regimen.dose_unit) return null;
  if (!regimen.confirmed || regimen.prn !== false || regimen.dose_quantity === null || regimen.dose_unit === null) return null;
  const factor = cadence(regimen.schedule);
  if (factor === null) return null;
  return regimen.dose_quantity * factor;
}

/**
 * Product-native units taken per day, only for confirmed, complete regimens
 * with a definite cadence and a verified matching label-amount dose unit.
 * Callers must supply evidence of that basis (the product's recorded serving
 * unit); matching the product form alone does not establish it. Missing
 * evidence returns null.
 */
export function dosesPerDay(
  regimen: Regimen,
  labelAmountDoseUnit: string | null = null,
): number | null {
  return unitsTaken(regimen, labelAmountDoseUnit, timesPerDay);
}

type Serving = { quantity: number | null; unit: string | null } | null;

function servingsTaken(regimen: Regimen, serving: Serving, cadence: Cadence): number | null {
  if (!serving || serving.quantity === null || serving.quantity <= 0) return null;
  const units = unitsTaken(regimen, serving.unit, cadence);
  return units === null ? null : units / serving.quantity;
}

/**
 * Label servings taken per day: units taken per day divided by the units in
 * one label serving ("Serving size: 2 capsules", 1 capsule daily → 0.5). For a
 * schedule with days off this is the average over its cycle (1 tablet every
 * other day → 0.5). Null without a recorded serving basis in the regimen's
 * own unit.
 */
export function servingsPerDay(regimen: Regimen, serving: Serving): number | null {
  return servingsTaken(regimen, serving, timesPerDay);
}

/**
 * Label servings taken on a day the product is taken (1 tablet every other
 * day → 1). The same as `servingsPerDay` for a schedule without days off.
 */
export function servingsOnDayTaken(regimen: Regimen, serving: Serving): number | null {
  return servingsTaken(regimen, serving, timesOnDayTaken);
}
