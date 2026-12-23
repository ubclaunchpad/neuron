import { z } from "zod";

export const GetShiftsInput = z
  .object({
    cursor: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Cursor must be in YYYY-MM format")
      .optional(),
    date: z.iso.date("Date must be in YYYY-MM-DD format").optional(),
    publishedOnly: z.boolean().optional(),
    userId: z.uuid().optional(),
    scheduleId: z.uuid().optional(),
    courseId: z.uuid().optional(),
  })
  .refine((input) => Boolean(input.cursor) !== Boolean(input.date), {
    message: "Provide either cursor (YYYY-MM) or date (YYYY-MM-DD)",
  });
export type GetShiftsInput = z.infer<typeof GetShiftsInput>;

export const ShiftIdInput = z.object({
  shiftId: z.uuid(),
});
export type ShiftIdInput = z.infer<typeof ShiftIdInput>;

export const CheckInInput = ShiftIdInput.extend({
  volunteerId: z.uuid().optional(),
});
export type CheckInInput = z.infer<typeof CheckInInput>;

export const CancelShiftInput = ShiftIdInput.extend({
  cancelReason: z.string(),
});
export type CancelShiftInput = z.infer<typeof CancelShiftInput>;

export const AbsenceRequestInput = z.object({
  details: z.string(),
  comments: z.string().optional(),
});
