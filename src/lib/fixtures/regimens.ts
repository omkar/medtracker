import type { Regimen } from "../schemas/regimen";

/**
 * Synthetic regimens for the product fixtures (§6). No PHI (§8) — no prescriber
 * names, no dates tied to a real person. Prescriber fields are left null.
 */
export const regimenFixtures: Regimen[] = [
  {
    confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: "fx-metformin-standard",
    dose_quantity: 1,
    dose_unit: "tablet",
    schedule: "twice_daily",
    timing: "with_food",
    prn: false,
    notes: null,
    start_date: null,
    prescriber: null,
  },
  {
    confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: "fx-tirzepatide",
    dose_quantity: 1,
    dose_unit: "pen injector",
    schedule: "weekly",
    timing: null,
    prn: false,
    notes: "Injected once weekly.",
    start_date: null,
    prescriber: null,
  },
  {
    confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: "fx-fish-oil",
    dose_quantity: 2,
    dose_unit: "softgel",
    schedule: "daily",
    timing: "morning",
    prn: false,
    notes: null,
    start_date: null,
    prescriber: null,
  },
  {
    confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: "fx-centrum-silver",
    dose_quantity: 1,
    dose_unit: "tablet",
    schedule: "daily",
    timing: "morning",
    prn: false,
    notes: null,
    start_date: null,
    prescriber: null,
  },
  {
    confirmed: true, prescribed_directions: null, schedule_note: null,
    product_id: "fx-sleep-blend",
    dose_quantity: 1,
    dose_unit: "capsule",
    schedule: "as_needed",
    timing: "bedtime",
    prn: true,
    notes: "Taken at bedtime as needed.",
    start_date: null,
    prescriber: null,
  },
];
