import { HolidaysSchema } from "../../holiday-schema";
import { formatDate } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { ScheduleType, WeekdayEnum } from "@/models/api/schedule";
import type { Control } from "react-hook-form";
import z from "zod";

const Single = z.object({
  type: z.literal("single"),
  extraDates: z.array(z.iso.date("Please fill out this field.")).min(1),
});

const Weekly = z.object({
  type: z.literal("weekly"),
  weekday: z
    .string("Please select a weekday.")
    .min(1, "Please select a weekday.")
    .pipe(WeekdayEnum),
  interval: z.coerce
    .number<string | number>("Please fill out this field.")
    .int("Please enter only whole numbers.")
    .min(1, "Interval must be at least 1."),
});

const Monthly = z.object({
  type: z.literal("monthly"),
  weekday: z
    .string("Please select a weekday.")
    .min(1, "Please select a weekday.")
    .pipe(WeekdayEnum),
  nth: z.coerce
    .number<string | number>("Please fill out this field.")
    .int("Please enter only whole numbers.")
    .min(1)
    .max(5),
});

export const ScheduleRuleEditSchema = z.discriminatedUnion("type", [
  Single,
  Weekly,
  Monthly,
]);

export type ScheduleRuleEditSchemaType = z.infer<typeof ScheduleRuleEditSchema>;

export const UserSchema = z.object({
  id: z.uuid(),
  label: z.string("Please fill out this field."),
  email: z.string("Please fill out this field."),
});

/** A cleared date picker yields null or ""; both mean "follow the term". */
const optionalDate = z
  .union([z.literal(""), z.iso.date()])
  .nullish()
  .transform((value) => (value === "" || value === null ? undefined : value));

export const ScheduleEditSchema = z
  .object({
    id: z.uuid().optional(),
    localStartTime: z.iso.time("Please fill out this field."),
    localEndTime: z.iso.time("Please fill out this field."),
    // The server checks it. An older browser may not know a saved zone.
    tzid: z.string(),
    volunteers: z.array(UserSchema),
    preferredVolunteerCount: z.coerce
      .number<
        string | number
      >("Please fill out the preferred number of volunteers.")
      .int("Please enter only whole numbers.")
      .min(1, "The preferred volunteer count must be at least 1."),
    instructors: z.array(UserSchema),
    /** A published schedule's new time applies after this day. Empty is now. */
    timeAfter: optionalDate,
    effectiveStart: optionalDate,
    effectiveEnd: optionalDate,
    holidays: HolidaysSchema,
    rule: ScheduleRuleEditSchema,
  })
  .superRefine((value, ctx): void => {
    // Mirrors the server's duration check; only compare once both parse.
    const start = z.iso.time().safeParse(value.localStartTime);
    const end = z.iso.time().safeParse(value.localEndTime);
    if (!start.success || !end.success) return;
    if (
      Temporal.PlainTime.compare(
        Temporal.PlainTime.from(start.data),
        Temporal.PlainTime.from(end.data),
      ) >= 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["localEndTime"],
        message: "End time must be after start time.",
      });
    }
  });

/** ISO dates that an unset custom range falls back to. */
export type TermDates = {
  start: string;
  end: string;
  /** The term is underway and shifts can only be added from `start`, today. */
  startsToday?: boolean;
};

/** Shifts can't be added in the past, so an addition starts today at the earliest. */
export const datesFrom = (
  today: string | undefined,
  { start, end }: TermDates,
): TermDates =>
  today && start < today
    ? { start: today, end, startsToday: true }
    : { start, end };

/** Adds the date-range check, which needs the term's dates for any custom
 * date left unset. Mirrors the server's check. */
export function scheduleEditSchemaFor(termDates: TermDates | undefined) {
  return ScheduleEditSchema.superRefine((value, ctx): void => {
    const start = value.effectiveStart ?? termDates?.start;
    const end = value.effectiveEnd ?? termDates?.end;
    if (termDates?.startsToday && value.effectiveStart) {
      if (value.effectiveStart < termDates.start)
        ctx.addIssue({
          code: "custom",
          path: ["effectiveStart"],
          message: "Choose today or a later date.",
        });
    }
    if (!start || !end || start <= end) return;
    const flagEnd = !!value.effectiveEnd;
    ctx.addIssue({
      code: "custom",
      path: [flagEnd ? "effectiveEnd" : "effectiveStart"],
      message: flagEnd
        ? `Choose a last day on or after ${formatDate(Temporal.PlainDate.from(start))}.`
        : "Start date can't be after the term ends.",
    });
  });
}

export type ScheduleEditSchemaInput = z.input<typeof ScheduleEditSchema>;
export type ScheduleEditSchemaOutput = z.output<typeof ScheduleEditSchema>;

export type ScheduleFormControl = Control<
  ScheduleEditSchemaInput,
  any,
  ScheduleEditSchemaOutput
>;
