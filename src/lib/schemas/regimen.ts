import { z } from "zod";
import { RegimenTiming, ScheduleKind } from "./enums";
import { Id, IsoDate } from "./common";

/** Missing facts remain null. Legacy regimens require review before calculation. */
export const Regimen = z
  .object({
    product_id: Id,
    dose_quantity: z.number().finite().positive().nullable().default(null),
    /** Product-native unit: tablet / capsule / mL / softgel / … (§6). */
    dose_unit: z.string().trim().min(1).nullable().default(null),
    schedule: ScheduleKind.nullable().default(null),
    /** The person's own words for a `custom_note` schedule ("every 3 days"). */
    schedule_note: z.string().trim().min(1).nullable().default(null),
    confirmed: z.boolean().default(false),
    prescribed_directions: z.string().nullable().default(null),
    timing: RegimenTiming.nullable().default(null),
    prn: z.boolean().nullable().default(null),
    notes: z.string().nullable().default(null),
    start_date: IsoDate.nullable().default(null),
    prescriber: z.string().min(1).nullable().default(null),
  })
  .superRefine((regimen, ctx) => {
    // An as-needed schedule is a PRN regimen by definition.
    if (regimen.schedule === "as_needed" && !regimen.prn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prn"],
        message: "An as_needed schedule must set prn = true.",
      });
    }
  });
export type Regimen = z.infer<typeof Regimen>;
