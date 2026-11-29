import { z } from "zod";
import { Id, IsoDateTime } from "./common";

/**
 * `person` — profile placeholder (§6). MVP is one per user; the entity exists
 * from day 1 so multi-profile can ship after MVP (§9 resolved decision 2). The
 * name is user-entered and optional (§8): the only "identifier" here is one the
 * user typed about themselves.
 */
export const Person = z.object({
  id: Id,
  name: z.string().min(1).nullable().default(null),
  created_at: IsoDateTime,
});
export type Person = z.infer<typeof Person>;
