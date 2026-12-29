import { useId } from "react";
import { DateInput } from "@/components/ui/date-input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { isoDateToJSDate, jsDateToIsoDate } from "@/lib/temporal-conversions";
import { dayLabel } from "../day-labels";

/**
 * Asks which upcoming shifts a change applies to. Empty means all of them.
 * Any date works as long as a shift comes after it, so the first one affected
 * is spelled out below.
 */
export function ShiftsAfterField({
  action,
  dates,
  today,
  value,
  onChange,
}: {
  action: "cancel" | "move";
  /** Days of the shifts still to start, in order. */
  dates: string[];
  today: string;
  value?: string;
  onChange: (value?: string) => void;
}) {
  const id = useId();
  const first = dates.find((date) => !value || date > value);
  const last = dates.at(-1);
  return (
    <Field>
      <FieldLabel htmlFor={id}>
        {action === "cancel" ? "Cancel shifts after" : "Move shifts after"}
      </FieldLabel>
      <DateInput
        id={id}
        value={isoDateToJSDate(value) ?? null}
        placeholder="Now"
        formatDateLabel={(date) => dayLabel(jsDateToIsoDate(date))}
        onChange={(date) => onChange(jsDateToIsoDate(date) || undefined)}
        onClear={() => onChange(undefined)}
        calendarProps={{
          today: isoDateToJSDate(today),
          defaultMonth: isoDateToJSDate(value ?? today),
          disabled: (date) => {
            const day = jsDateToIsoDate(date);
            return day < today || !last || day >= last;
          },
        }}
      />
      <FieldDescription aria-live="polite">
        {first
          ? `The first shift ${action === "cancel" ? "cancelled" : "moved"} is ${dayLabel(first)}.`
          : "No shifts are left after this day."}
      </FieldDescription>
    </Field>
  );
}

/** A date before the next shift leaves nothing out, which is what empty means. */
export const normalizeAfter = (dates: string[], after?: string) =>
  after && dates[0] && after >= dates[0] ? after : undefined;
