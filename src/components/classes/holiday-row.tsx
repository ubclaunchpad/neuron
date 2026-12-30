"use client";

import { DateRangeInput } from "@/components/ui/date-input";
import { Field, FieldError } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { isoDateToJSDate, jsDateToIsoDate } from "@/lib/temporal-conversions";
import { Plus, Trash2 } from "lucide-react";
import type { ControllerRenderProps, FieldErrors } from "react-hook-form";
import type { z } from "zod";
import type { HolidaysSchema } from "./holiday-schema";
type Holiday = z.output<typeof HolidaysSchema>[number];
export function HolidayRow({
  index,
  remove,
  invalid,
  errors,
  today,
  disabled,
  field: { value, onChange, ...field },
}: {
  index: number;
  remove: (index: number) => void;
  invalid: boolean;
  errors?: FieldErrors<Holiday>;
  /** The day to mark as today, if it isn't the browser's. */
  today?: Date;
  disabled?: boolean;
  field: Pick<
    ControllerRenderProps<{ holidays?: Holiday[] }, `holidays.${number}`>,
    "value" | "name" | "ref" | "onBlur" | "onChange" | "disabled"
  >;
}) {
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
          calendarProps={{ today }}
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
            onClick={() => remove(index)}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      <FieldError errors={errors?.root ?? errors?.from ?? errors?.to} />
    </Field>
  );
}
export function AddHolidayButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex justify-start">
      <Button type="button" variant="outline" size="sm" onClick={onClick}>
        <Plus />
        Add holiday
      </Button>
    </div>
  );
}
