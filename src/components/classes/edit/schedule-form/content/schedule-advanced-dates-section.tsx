import { useState } from "react";
import { useFormState } from "react-hook-form";
import { useFieldErrors } from "@/components/form/use-field-errors";
import { FormDateInputField } from "@/components/form/FormDatePicker";
import { FieldDescription } from "@/components/ui/field";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { formatDate } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import type { ScheduleFormControl, TermDates } from "../schema";

function fallbackLabel(date: string | undefined, edge: string) {
  return date
    ? `${formatDate(Temporal.PlainDate.from(date))} · ${edge}`
    : `Same as ${edge}`;
}

export function ScheduleAdvancedDatesSection({
  control,
  termDates,
  defaultOpen,
  today,
}: {
  control: ScheduleFormControl;
  termDates?: TermDates;
  /** Start open when a custom date is already set. */
  defaultOpen?: boolean;
  today?: Date;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const { submitCount } = useFormState({ control });
  const errorAt = useFieldErrors(control, ["effectiveStart", "effectiveEnd"]);
  const hasDateError = Boolean(
    errorAt("effectiveStart") ?? errorAt("effectiveEnd"),
  );

  // A failed submit opens the section so its date error is visible; the user
  // can still collapse it afterwards.
  const [seenSubmitCount, setSeenSubmitCount] = useState(submitCount);
  if (seenSubmitCount !== submitCount) {
    setSeenSubmitCount(submitCount);
    if (hasDateError) setOpen(true);
  }

  return (
    <Accordion
      type="single"
      collapsible
      value={open ? "effective-dates" : ""}
      onValueChange={(value) => setOpen(value === "effective-dates")}
    >
      <AccordionItem value="effective-dates">
        <AccordionTrigger variant="section">Custom date range</AccordionTrigger>
        <AccordionContent>
          {/* The trigger is this section's heading: description sits close
              under it, the date pair follows at the section gap. */}
          <div className="flex flex-col gap-5 pt-1">
            <FieldDescription variant="subtitle">
              This schedule follows the term&apos;s dates unless you set its own
              here.
            </FieldDescription>
            {/* An empty date shows the term date it falls back to, and
                picking that date leaves it unset. */}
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
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
