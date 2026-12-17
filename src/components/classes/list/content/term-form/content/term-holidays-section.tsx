"use client";

import { ArrayController } from "@/components/form/utils/ArrayController";
import { DateRangeInput } from "@/components/ui/date-input";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { isoDateToJSDate, jsDateToIsoDate } from "@/lib/temporal-conversions";
import { Plus, Trash2 } from "lucide-react";
import { Controller, type FieldErrors } from "react-hook-form";
import type { TermEditSchemaInput } from "../schema";
import { useTermForm } from "../term-form-provider";

export function TermHolidaysSection() {
  const { form, fullErrors } = useTermForm();

  return (
    <FieldSet>
      <FieldLegend>Holidays</FieldLegend>
      <FieldDescription>
        No classes in this term run on these dates.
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
                  render={({
                    field: { value, onChange, ...field },
                    fieldState,
                  }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <div className="flex items-center gap-2">
                        <DateRangeInput
                          value={{
                            from: isoDateToJSDate(value!.from),
                            to: isoDateToJSDate(value!.to),
                          }}
                          onChange={(dateRange) =>
                            onChange({
                              // Keep the saved row's id so the edit updates it.
                              ...value,
                              from: jsDateToIsoDate(dateRange?.from),
                              to: jsDateToIsoDate(dateRange?.to),
                            })
                          }
                          className="min-w-0 flex-1"
                          aria-label={`Holiday ${index + 1}`}
                          aria-invalid={fieldState.invalid}
                          {...field}
                        />
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="icon"
                          aria-label={`Remove holiday ${index + 1}`}
                          onClick={() => remove(index)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      <FieldError
                        errors={
                          fullErrors.holidays?.[index]?.root ??
                          fullErrors.holidays?.[index]?.from ??
                          fullErrors.holidays?.[index]?.to
                        }
                      />
                    </Field>
                  )}
                />
              ))}

              <div className="flex justify-start">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append({ from: "", to: "" })}
                >
                  <Plus />
                  Add holiday
                </Button>
              </div>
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
