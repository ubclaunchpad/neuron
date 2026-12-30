"use client";

import { useFieldErrors } from "@/components/form/use-field-errors";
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
import type { ReactNode } from "react";
import {
  Controller,
  useFieldArray,
  type Control,
  type FieldErrors,
} from "react-hook-form";
import type { z } from "zod";
import type { HolidaysSchema } from "./holiday-schema";

type HolidayFormValues = { holidays?: z.input<typeof HolidaysSchema> };
type Holiday = z.output<typeof HolidaysSchema>[number];

/** Edits the `holidays` list of a term or schedule form. */
export function HolidaysFieldSet<TFieldValues extends HolidayFormValues>({
  description,
  legendVariant,
  today,
  disabled,
  ...props
}: {
  description: ReactNode;
  /** `label` when the fieldset sits inside a larger section. */
  legendVariant?: "legend" | "label";
  control: Control<TFieldValues, any, any>;
  /** The day to mark as today, if it isn't the browser's. */
  today?: Date;
  disabled?: boolean;
}) {
  // Only `holidays` is touched here, but `Control` is invariant in the form's
  // values, so a form with more fields isn't assignable without the cast.
  const control = props.control as unknown as Control<HolidayFormValues>;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "holidays",
    keyName: "key",
  });
  const errorAt = useFieldErrors(control, "holidays");

  return (
    <FieldSet>
      <FieldLegend variant={legendVariant}>Holidays</FieldLegend>
      <FieldDescription>{description}</FieldDescription>

      {/* A locked list without holidays has nothing to show. An empty group
          would still take the fieldset's gap. */}
      {(fields.length > 0 || !disabled) && (
        <FieldGroup spacing="compact">
          {fields.map(({ key }, index) => (
            <HolidayRow
              key={key}
              control={control}
              index={index}
              today={today}
              disabled={disabled}
              onRemove={() => remove(index)}
            />
          ))}
          {!disabled && (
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
          )}
        </FieldGroup>
      )}
      <FieldError errors={errorAt("holidays")?.root} />
    </FieldSet>
  );
}

function HolidayRow({
  control,
  index,
  today,
  disabled,
  onRemove,
}: {
  control: Control<HolidayFormValues>;
  index: number;
  today?: Date;
  disabled?: boolean;
  onRemove: () => void;
}) {
  return (
    <Controller
      control={control}
      name={`holidays.${index}`}
      render={({
        field: { value, onChange, ...field },
        fieldState: { invalid, error },
      }) => {
        // The row's own error holds one for each of its dates.
        const errors: FieldErrors<Holiday> | undefined = error;
        return (
          <Field data-invalid={invalid}>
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
                today={today}
                className="min-w-0 flex-1"
                aria-label={`Holiday ${index + 1}`}
                aria-invalid={invalid}
                {...field}
                disabled={disabled ?? field.disabled}
              />
              {!disabled && (
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon"
                  aria-label={`Remove holiday ${index + 1}`}
                  onClick={onRemove}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <FieldError errors={errors?.root ?? errors?.from ?? errors?.to} />
          </Field>
        );
      }}
    />
  );
}
