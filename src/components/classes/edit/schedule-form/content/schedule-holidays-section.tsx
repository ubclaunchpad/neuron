"use client";

import { ArrayController } from "@/components/form/utils/ArrayController";
import {
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { HolidayRow, AddHolidayButton } from "@/components/classes/holiday-row";
import { Controller, useFormState } from "react-hook-form";
import type { ScheduleFormControl } from "../schema";
export function ScheduleHolidaysSection({
  control,
  published,
  today,
}: {
  control: ScheduleFormControl;
  published: boolean;
  today?: Date;
}) {
  const { errors: fullErrors } = useFormState({ control });
  return (
    <FieldSet>
      <FieldLegend>Holidays</FieldLegend>
      <FieldDescription>
        Only this schedule skips these dates. Term holidays still apply.
        {published &&
          " Saving the class cancels affected upcoming shifts and notifies volunteers. Removing a holiday won’t restore cancelled shifts."}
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
                      errors={fullErrors.holidays?.[index]}
                    />
                  )}
                />
              ))}
              <AddHolidayButton onClick={() => append({ from: "", to: "" })} />
            </FieldGroup>
            <FieldError errors={fullErrors.holidays?.root} />
          </>
        )}
      />
    </FieldSet>
  );
}
