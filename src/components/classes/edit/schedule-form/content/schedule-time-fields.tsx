import { useState } from "react";
import { useWatch, type UseFormSetValue } from "react-hook-form";
import { FormFieldController } from "@/components/form/FormField";
import { FormInput } from "@/components/form/FormInput";
import { FormFieldLayout } from "@/components/form/FormLayout";
import { TimeZoneCombobox } from "@/components/time-zone-combobox";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import type { Meeting } from "@/models/schedule";
import { dayLabel } from "../../../day-labels";
import { isSameTime } from "../../schedule-changes";
import { ShiftsAfterField } from "../../shifts-after-field";
import type { ScheduleEditSchemaInput, ScheduleFormControl } from "../schema";

/** What a published schedule has coming up. Its time is all that can change. */
export type UpcomingMeetings = {
  next: Meeting;
  /** The first upcoming shift that runs at another time. */
  later?: Meeting;
  /** Days of the shifts still to start, in order. */
  dates: string[];
  today: string;
  /** The last day, if the rest was cancelled. */
  until?: string;
};

/** The day to start from so that a planned change never takes effect. */
export const dayBefore = (dates: string[], later?: Meeting) =>
  later && dates.filter((date) => date < later.date).at(-1);

function minutesBetween(start: string, end: string) {
  if (!start || !end) return undefined;
  const minutes = Temporal.PlainTime.from(start)
    .until(Temporal.PlainTime.from(end))
    .total("minutes");
  return minutes > 0 ? minutes : undefined;
}

function endAfter(start: string, minutes: number) {
  const from = Temporal.PlainTime.from(start);
  const end = from.add({ minutes });
  // Times wrap at midnight, and a meeting can't cross it.
  return Temporal.PlainTime.compare(end, from) > 0
    ? end.toString({ smallestUnit: "minute" })
    : undefined;
}

export function ScheduleTimeFields({
  control,
  setValue,
  initial,
  upcoming,
}: {
  control: ScheduleFormControl;
  setValue: UseFormSetValue<ScheduleEditSchemaInput>;
  initial: ScheduleEditSchemaInput;
  upcoming?: UpcomingMeetings;
}) {
  const [start, end] = useWatch({
    control,
    name: ["localStartTime", "localEndTime"],
  });
  // Typing a time passes through others, so remember the last real length.
  const [length, setLength] = useState(() =>
    minutesBetween(initial.localStartTime, initial.localEndTime),
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <FormFieldController control={control} name="localStartTime">
          {({ onChange, ...field }) => (
            <FormFieldLayout label="Start time" required>
              <FormInput
                {...field}
                type="time"
                onChange={(value) => {
                  onChange(value);
                  const next = value && length && endAfter(value, length);
                  if (next)
                    setValue("localEndTime", next, { shouldDirty: true });
                }}
              />
            </FormFieldLayout>
          )}
        </FormFieldController>
        <FormFieldController control={control} name="localEndTime">
          {({ onChange, ...field }) => (
            <FormFieldLayout label="End time" required>
              <FormInput
                {...field}
                type="time"
                onChange={(value) => {
                  onChange(value);
                  setLength(minutesBetween(start, value) ?? length);
                }}
              />
            </FormFieldLayout>
          )}
        </FormFieldController>
        <FormFieldController control={control} name="tzid">
          {({ value, onChange, onBlur, id, ...field }) => (
            <FormFieldLayout
              label="Time zone"
              required
              className="col-span-2 sm:col-span-1"
            >
              <TimeZoneCombobox
                id={id}
                value={value}
                onValueChange={onChange}
                onBlur={onBlur}
                disabled={!!upcoming}
                aria-invalid={field["aria-invalid"]}
              />
            </FormFieldLayout>
          )}
        </FormFieldController>
      </div>
      {upcoming && (
        <NewTimeStart
          control={control}
          setValue={setValue}
          upcoming={upcoming}
          changed={
            !isSameTime(
              { localStartTime: start, localEndTime: end },
              {
                localStartTime: upcoming.next.start,
                localEndTime: upcoming.next.end,
              },
            )
          }
        />
      )}
    </>
  );
}

function NewTimeStart({
  control,
  setValue,
  upcoming: { next, later, dates, today },
  changed,
}: {
  control: ScheduleFormControl;
  setValue: UseFormSetValue<ScheduleEditSchemaInput>;
  upcoming: UpcomingMeetings;
  changed: boolean;
}) {
  const timeAfter = useWatch({ control, name: "timeAfter" }) ?? undefined;
  const setAfter = (value?: string) =>
    setValue("timeAfter", value, { shouldDirty: true });
  const planned =
    later &&
    `${formatTimeRange(later.start, later.end)} on ${dayLabel(later.date)}`;
  if (changed)
    return (
      <>
        <ShiftsAfterField
          action="move"
          dates={dates}
          today={today}
          value={timeAfter}
          onChange={setAfter}
        />
        {planned && (
          <FieldDescription>
            A change to {planned} is already planned.
          </FieldDescription>
        )}
      </>
    );
  if (!later) return null;
  const current = formatTimeRange(next.start, next.end);
  const keepAfter = dayBefore(dates, later);
  const kept = timeAfter === keepAfter;
  return (
    <FieldDescription>
      {kept ? `Stays at ${current}. ` : `Changes to ${planned}. `}
      <Button
        type="button"
        variant="link-primary"
        onClick={() => setAfter(kept ? undefined : keepAfter)}
      >
        {kept ? "Undo" : `Keep ${current}`}
      </Button>
    </FieldDescription>
  );
}
