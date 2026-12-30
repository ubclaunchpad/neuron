"use client";

import { useFieldErrors } from "@/components/form/use-field-errors";
import { ArrayController } from "@/components/form/utils/ArrayController";
import {
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { HolidayRow, AddHolidayButton } from "@/components/classes/holiday-row";
import { Controller, useWatch } from "react-hook-form";
import type { ScheduleFormControl } from "../schema";

export function ScheduleHolidaysSection({
  control,
  today,
  disabled,
}: {
  control: ScheduleFormControl;
  today?: Date;
  disabled?: boolean;
}) {
  const errorAt = useFieldErrors(control, "holidays");
  const count = useWatch({
    control,
    name: "holidays",
    compute: (holidays) => holidays?.length ?? 0,
  });
  return (
    <FieldSet>
      <FieldLegend>Holidays</FieldLegend>
      <FieldDescription>
        {disabled && !count
          ? "This schedule has no holidays of its own. Term holidays still apply."
          : "Only this schedule skips these dates. Term holidays still apply."}
      </FieldDescription>

      <ArrayController
        control={control}
        name="holidays"
        keyName="key"
        render={({ fields, append, remove }) => (
          <>
            <FieldGroup spacing="compact">
              {fields.map((value, index) => (
                <Controller
                  key={value.key}
                  name={`holidays.${index}`}
                  control={control}
                  render={({ field, fieldState }) => (
                    <HolidayRow
                      index={index}
                      field={field}
                      invalid={fieldState.invalid}
                      remove={remove}
                      today={today}
                      disabled={disabled}
                      errors={fieldState.error}
                    />
                  )}
                />
              ))}
              {!disabled && (
                <AddHolidayButton
                  onClick={() => append({ from: "", to: "" })}
                />
              )}
            </FieldGroup>
            <FieldError errors={errorAt("holidays")?.root} />
          </>
        )}
      />
    </FieldSet>
  );
}
