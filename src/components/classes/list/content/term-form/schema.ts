import type { Term } from "@/models/term";
import { Temporal } from "@/lib/temporal";
import z from "zod";

// A new row with neither date is an untouched "Add holiday" click, not an
// error. It validates here and is dropped from the output below, so row
// indexes (and the errors keyed by them) still line up with what's on screen.
// A saved row with both dates cleared is an error instead: dropping it would
// silently delete the holiday; its remove button does that explicitly.
const optionalDate = z.union([z.literal(""), z.iso.date()]);

const TermHolidaySchema = z
  .object({
    id: z.uuid().optional(),
    from: optionalDate,
    to: optionalDate,
  })
  .superRefine((value, ctx): void => {
    if (!value.from && !value.to && !value.id) return;
    if (!value.from || !value.to) {
      ctx.addIssue({
        code: "custom",
        path: [value.from ? "to" : "from"],
        message: "Please fill out this field.",
      });
      return;
    }

    const from = Temporal.PlainDate.from(value.from);
    const to = Temporal.PlainDate.from(value.to);
    if (Temporal.PlainDate.compare(from, to) > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "End date must be after start date.",
      });
    }
  });
export type TermHolidaySchemaType = z.input<typeof TermHolidaySchema>;

export const TermEditSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().nonempty("Please fill out this field."),
    startDate: z.iso.date("Please fill out this field."),
    endDate: z.iso.date("Please fill out this field."),
    holidays: z
      .array(TermHolidaySchema)
      .default([])
      .transform((holidays) =>
        holidays.filter((holiday) => holiday.from && holiday.to),
      ),
  })
  .superRefine((value, ctx): void => {
    if (value.startDate && value.endDate) {
      const from = Temporal.PlainDate.from(value.startDate);
      const to = Temporal.PlainDate.from(value.endDate);
      if (Temporal.PlainDate.compare(from, to) >= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: "End date must be after start date.",
        });
      }
    }
  });
export type TermEditSchemaInput = z.input<typeof TermEditSchema>;
export type TermEditSchemaOutput = z.output<typeof TermEditSchema>;

export function toFormValues(term?: Term): TermEditSchemaInput {
  return {
    id: term?.id,
    name: term?.name ?? "",
    startDate: term?.startDate ?? "",
    endDate: term?.endDate ?? "",
    holidays:
      term?.holidays.map((holiday) => ({
        id: holiday.id,
        from: holiday.startsOn,
        to: holiday.endsOn,
      })) ?? [],
  } as const;
}
