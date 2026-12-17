import { isoDateToJSDate, jsDateToIsoDate } from "@/lib/temporal-conversions";
import type { ComponentProps } from "react";
import type {
  Control,
  ControllerProps,
  FieldPath,
  FieldValues,
} from "react-hook-form";
import { DateInput } from "../ui/date-input";
import { FormFieldController } from "./FormField";
import { FormFieldLayout } from "./FormLayout";

export interface FormDateInputProps extends Omit<
  React.ComponentProps<typeof DateInput>,
  "value" | "onChange"
> {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  clearable?: boolean;
  /**
   * The date an empty field stands for (e.g. the term's start). Picking it
   * stores no value, so the field keeps following that date if it changes.
   */
  fallbackDate?: string;
}

function FormDateInput({
  value,
  onChange,
  clearable,
  fallbackDate,
  calendarProps,
  ...props
}: FormDateInputProps) {
  const selected = isoDateToJSDate(value);

  return (
    <DateInput
      value={selected}
      // Open on the chosen date, or the date an empty field stands for,
      // rather than today's month.
      calendarProps={{
        defaultMonth: selected ?? isoDateToJSDate(fallbackDate),
        ...calendarProps,
      }}
      onChange={(date) => {
        const next = jsDateToIsoDate(date);
        onChange(
          (!next && clearable) || (fallbackDate && next === fallbackDate)
            ? null
            : next,
        );
      }}
      onClear={clearable ? () => onChange(null) : undefined}
      {...props}
    />
  );
}

export interface FormDateInputFieldProps<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
> extends Omit<ComponentProps<typeof DateInput>, "value" | "onChange"> {
  name: TName;
  control: Control<TFieldValues, any, TTransformedValues>;
  label?: React.ReactNode;
  description?: React.ReactNode;
  required?: boolean;
  hideErrors?: boolean;
  placeholder?: string;
  clearable?: boolean;
  fallbackDate?: string;
  className?: string;
}

function FormDateInputField<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>({
  name,
  control,
  label,
  description,
  required,
  hideErrors,
  clearable,
  fallbackDate,
  ...inputProps
}: FormDateInputFieldProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormFieldController name={name} control={control}>
      {({ value, onChange, ...field }) => (
        <FormFieldLayout
          label={label}
          description={description}
          required={required}
          hideErrors={hideErrors}
        >
          <FormDateInput
            clearable={clearable}
            fallbackDate={fallbackDate}
            value={value}
            onChange={onChange}
            {...inputProps}
            {...field}
          />
        </FormFieldLayout>
      )}
    </FormFieldController>
  );
}

export { FormDateInput, FormDateInputField };
