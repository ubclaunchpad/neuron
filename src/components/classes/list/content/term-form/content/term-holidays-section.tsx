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
import { Controller, type FieldErrors } from "react-hook-form";
import type { TermEditSchemaInput } from "../schema";
import { useTermForm } from "../term-form-provider";

export function TermHolidaysSection() {
  const { form, fullErrors } = useTermForm();

  return (
    <FieldSet>
      <FieldLegend>Holidays</FieldLegend>
      <FieldDescription>
        All schedules skip these dates. Saving cancels affected future shifts
        and sends notices. Removing a holiday won’t restore shifts.
      </FieldDescription>

      <ArrayController
        control={form.control}
        name="holidays"
        keyName="key"
        render={({ fields, append, remove }) => (
          <>
            <FieldGroup spacing="compact">
              {fields.map((value, index) => (
                <Controller
                  key={value.key}
                  name={`holidays.${index}`}
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <HolidayRow
                      index={index}
                      field={field}
                      invalid={fieldState.invalid}
                      remove={remove}
                      errors={fullErrors.holidays?.[index]}
                    />
                  )}
                />
              ))}
              <AddHolidayButton onClick={() => append({ from: "", to: "" })} />
            </FieldGroup>
            <FieldError
              errors={
                (fullErrors as FieldErrors<TermEditSchemaInput>).holidays?.root
              }
            />
          </>
        )}
      />
    </FieldSet>
  );
}
