import { ShiftImpact } from "./schedule";
import { z } from "zod";

export const TermIdInput = z.object({
  termId: z.uuid(),
});

const Holiday = z.strictObject({
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
});
export type Holiday = z.infer<typeof Holiday>;

const UpdatedHoliday = z.object({
  id: z.uuid(),
  startsOn: z.iso.date().optional(),
  endsOn: z.iso.date().optional(),
});
export type UpdatedHoliday = z.infer<typeof UpdatedHoliday>;

export const CreateTermInput = z.object({
  name: z.string().min(1),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  holidays: z.array(Holiday).default([]),
  // Publishing at creation needs the terms:publish permission; the router
  // checks it because the create procedure only requires terms:create.
  // Only `true` is accepted: unpublishing goes through its own procedure.
  published: z.literal(true).optional(),
});
export type CreateTermInput = z.infer<typeof CreateTermInput>;

export const UpdateTermInput = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional(),
  reviewed: ShiftImpact.optional(),
  revision: z.int().nonnegative().optional(),
  addedHolidays: z.array(Holiday).default([]),
  updatedHolidays: z.array(UpdatedHoliday).default([]),
  deletedHolidays: z.array(z.uuid()).default([]),
  // Publishing alongside an edit needs terms:publish; see CreateTermInput.
  published: z.literal(true).optional(),
});
export type UpdateTermInput = z.infer<typeof UpdateTermInput>;
