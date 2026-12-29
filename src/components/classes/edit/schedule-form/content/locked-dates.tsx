import { useId } from "react";
import { DateInput } from "@/components/ui/date-input";
import { Field, FieldLabel } from "@/components/ui/field";
import { isoDateToJSDate } from "@/lib/temporal-conversions";
import { clientApi } from "@/trpc/client";

/**
 * When a published schedule runs, which publishing settles. Without dates of its
 * own it follows the term.
 */
export function LockedDates({
  termId,
  start,
  end,
}: {
  termId?: string;
  start?: string;
  end?: string;
}) {
  // The dialog can open before the editor has loaded the term.
  const { data: term } = clientApi.term.byId.useQuery(
    { termId: termId ?? "" },
    { enabled: !!termId },
  );
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <LockedDate
        label="Start date"
        value={start ?? term?.startDate}
        fallback="Term start"
      />
      <LockedDate
        label="End date"
        value={end ?? term?.endDate}
        fallback="Term end"
      />
    </div>
  );
}

function LockedDate({
  label,
  value,
  fallback,
}: {
  label: string;
  value?: string;
  /** Shown while the term's dates load. */
  fallback: string;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <DateInput
        // Start over once the date is known. It can't be edited here.
        key={value}
        id={id}
        defaultValue={isoDateToJSDate(value)}
        placeholder={fallback}
        disabled
      />
    </Field>
  );
}
