import { useState } from "react";
import { useFormState, useWatch, type UseFormSetValue } from "react-hook-form";
import { FormFieldController } from "@/components/form/FormField";
import { FormInput } from "@/components/form/FormInput";
import { FormFieldLayout } from "@/components/form/FormLayout";
import { TimeZoneCombobox } from "@/components/time-zone-combobox";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { dayLabel } from "../../../day-labels";
import {
  dayBefore,
  matchesMeeting,
  type UpcomingMeetings,
} from "../../schedule-changes";
import { ShiftsAfterField } from "../../shifts-after-field";
import type { ScheduleEditSchemaInput, ScheduleFormControl } from "../schema";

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
  upcoming,
}: {
  control: ScheduleFormControl;
  setValue: UseFormSetValue<ScheduleEditSchemaInput>;
  upcoming?: UpcomingMeetings;
}) {
  const [localStartTime, localEndTime, timeAfter] = useWatch({
    control,
    name: ["localStartTime", "localEndTime", "timeAfter"],
  });
  const { isSubmitted } = useFormState({ control });
  // Typing a time passes through others, so remember the last real length.
  const [length, setLength] = useState(() =>
    minutesBetween(localStartTime, localEndTime),
  );
  function timeField(
    name: "localStartTime" | "localEndTime",
    label: string,
    afterChange: (value: string) => void,
  ) {
    return (
      <FormFieldController control={control} name={name}>
        {(field) => (
          <FormFieldLayout label={label} required>
            <FormInput
              {...field}
              type="time"
              onChange={(value) => {
                field.onChange(value);
                afterChange(value);
              }}
            />
          </FormFieldLayout>
        )}
      </FormFieldController>
    );
  }

  const { next, later } = upcoming ?? {};
  const changed =
    next && !matchesMeeting({ localStartTime, localEndTime }, next);
  const planned =
    later &&
    `${formatTimeRange(later.start, later.end)} on ${dayLabel(later.date)}`;
  const current =
    next && later && !changed && formatTimeRange(next.start, next.end);
  const keepAfter = upcoming && !changed ? dayBefore(upcoming) : undefined;
  const kept = (timeAfter ?? undefined) === keepAfter;
  const setAfter = (value?: string) =>
    setValue("timeAfter", value, { shouldDirty: true });

  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {timeField("localStartTime", "Start time", (value) => {
          const end = value && length ? endAfter(value, length) : undefined;
          // An error on the end time can come from the start.
          setValue("localEndTime", end ?? localEndTime, {
            shouldDirty: true,
            shouldValidate: isSubmitted,
          });
        })}
        {timeField("localEndTime", "End time", (value) => {
          setLength(minutesBetween(localStartTime, value) ?? length);
        })}
        <FormFieldController control={control} name="tzid">
          {({ value, onChange, onBlur, id, ...field }) => (
            <FormFieldLayout
              label="Time zone"
              required={!upcoming}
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
      {upcoming && changed && (
        <>
          <ShiftsAfterField
            action="move"
            dates={upcoming.dates}
            today={upcoming.today}
            value={timeAfter ?? undefined}
            onChange={setAfter}
          />
          {planned && (
            <FieldDescription>
              A change to {planned} is already planned.
            </FieldDescription>
          )}
        </>
      )}
      {current && (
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
      )}
    </>
  );
}
