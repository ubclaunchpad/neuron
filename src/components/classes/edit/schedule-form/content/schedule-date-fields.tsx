import { FormDateInputField } from "@/components/form/FormDatePicker";
import { formatDate } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import type { ScheduleFormControl, TermDates } from "../schema";

function fallbackLabel(date: string | undefined, edge: string) {
  return date
    ? `${formatDate(Temporal.PlainDate.from(date))} · ${edge}`
    : `Same as ${edge}`;
}

/** The schedule's own date range. An empty date shows the term date it falls
 * back to, and picking that date leaves it unset. */
export function ScheduleDateFields({
  control,
  termDates,
  today,
}: {
  control: ScheduleFormControl;
  termDates?: TermDates;
  today?: Date;
}) {
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <FormDateInputField
        control={control}
        clearable
        calendarProps={{ today }}
        name="effectiveStart"
        label="Start date"
        clearLabel="Clear start date"
        fallbackDate={termDates?.start}
        placeholder={fallbackLabel(
          termDates?.start,
          termDates?.startsToday ? "today" : "term start",
        )}
      />
      <FormDateInputField
        control={control}
        clearable
        calendarProps={{ today }}
        name="effectiveEnd"
        label="End date"
        clearLabel="Clear end date"
        fallbackDate={termDates?.end}
        placeholder={fallbackLabel(termDates?.end, "term end")}
      />
    </div>
  );
}
