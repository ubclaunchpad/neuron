import { AVAILABILITY_SLOTS } from "@/constants";
import { BitString } from "@/models/extensions/BitString";
import { z } from "zod";

export const SaveAvailabilityInput = z.object({
  termId: z.uuid(),
  slots: BitString(AVAILABILITY_SLOTS),
  // Any non-negative count; the column is a Postgres integer.
  hoursPerWeek: z.int32().nonnegative().nullable(),
});
export type SaveAvailabilityInput = z.infer<typeof SaveAvailabilityInput>;

export const ExportAvailabilityInput = z.object({
  termId: z.uuid(),
  search: z.string().optional(),
});
export type ExportAvailabilityInput = z.infer<typeof ExportAvailabilityInput>;
