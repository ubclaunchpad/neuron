import type { Term } from "@/models/term";
import { Temporal } from "@/lib/temporal";
import z from "zod";
import diff from "microdiff";

import { HolidaysSchema } from "../../../holiday-schema";
export type TermHolidaySchemaType = NonNullable<
  z.input<typeof HolidaysSchema>
>[number];

export const TermEditSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().nonempty("Please fill out this field."),
    startDate: z.iso.date("Please fill out this field."),
    endDate: z.iso.date("Please fill out this field."),
    holidays: HolidaysSchema,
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

// Unpublishing changes the revision while the editor stays open. Only adopt
// a fresh revision if every editable value still matches the original form.
export function termEditState(baseline?: Term, latest?: Term) {
  const initial = toFormValues(baseline);
  const revision =
    latest && !diff(initial, toFormValues(latest)).length
      ? latest.revision
      : baseline?.revision;
  return { initial, revision };
}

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
