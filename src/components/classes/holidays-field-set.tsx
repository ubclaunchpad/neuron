"use client";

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
  useFormState,
  type Control,
  type FieldErrors,
} from "react-hook-form";
import type { z } from "zod";
import type { HolidaysSchema } from "./holiday-schema";

type HolidayFormValues = { holidays?: z.input<typeof HolidaysSchema> };

/** Edits the `holidays` list of a term or schedule form. */
export function HolidaysFieldSet<TFieldValues extends HolidayFormValues>({
  description,
  ...props
}: {
  description: ReactNode;
  control: Control<TFieldValues, any, any>;
}) {
  // Only `holidays` is touched here, but `Control` is invariant in the form's
  // values, so a form with more fields isn't assignable without the cast.
  const control = props.control as unknown as Control<HolidayFormValues>;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "holidays",
    keyName: "key",
  });
  const { errors } = useFormState({ control });

  return (
    <FieldSet>
      <FieldLegend>Holidays</FieldLegend>
      <FieldDescription>{description}</FieldDescription>

      <FieldGroup spacing="compact">
        {fields.map(({ key }, index) => (
          <HolidayRow
            key={key}
            control={control}
            index={index}
            errors={errors.holidays?.[index]}
            onRemove={() => remove(index)}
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
      <FieldError errors={errors.holidays?.root} />
    </FieldSet>
  );
}

function HolidayRow({
  control,
  index,
  errors,
  onRemove,
}: {
  control: Control<HolidayFormValues>;
  index: number;
  errors?: FieldErrors<NonNullable<HolidayFormValues["holidays"]>[number]>;
  onRemove: () => void;
}) {
  return (
    <Controller
      control={control}
      name={`holidays.${index}`}
      render={({
        field: { value, onChange, ...field },
        fieldState: { invalid },
      }) => (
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
              className="min-w-0 flex-1"
              aria-label={`Holiday ${index + 1}`}
              aria-invalid={invalid}
              {...field}
            />
            <Button
              type="button"
              variant="ghost-muted"
              size="icon"
              aria-label={`Remove holiday ${index + 1}`}
              onClick={onRemove}
            >
              <Trash2 />
            </Button>
          </div>
          <FieldError errors={errors?.root ?? errors?.from ?? errors?.to} />
        </Field>
      )}
    />
  );
}
