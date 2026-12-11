import { z } from "zod";

export const AssignmentSchedulesInput = z.object({ termId: z.uuid() });
export const AssignmentCandidatesInput = z.object({
  scheduleId: z.uuid(),
  search: z.string().trim().max(200).default(""),
  includeUnavailable: z.boolean().default(false),
  cursor: z.number().int().nonnegative().nullish(),
  perPage: z.number().int().min(1).max(100).default(50),
});
export const SetAssignedInput = z.object({
  scheduleId: z.uuid(),
  volunteerId: z.uuid(),
  assigned: z.boolean(),
  overrides: z
    .object({
      availability: z.boolean().default(false),
      overstaffing: z.boolean().default(false),
    })
    .default({ availability: false, overstaffing: false }),
  expectedRevision: z.string().optional(),
});
export type AssignmentCandidatesInput = z.infer<
  typeof AssignmentCandidatesInput
>;
export type SetAssignedInput = z.infer<typeof SetAssignedInput>;
