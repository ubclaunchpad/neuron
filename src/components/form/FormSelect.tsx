import { Children, isValidElement, type ComponentProps } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { FormFieldController } from "./FormField";
import {
  FormFieldLayout,
  type FormFieldBaseProps,
  type FormFieldLayoutProps,
} from "./FormLayout";

type SelectItemLikeProps = {
  value?: unknown;
  children?: React.ReactNode;
};

function inferSelectItems(
  children: React.ReactNode,
): { value: string; label: React.ReactNode }[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<SelectItemLikeProps>(child)) {
      return [];
    }

    if (typeof child.props.value === "string") {
      return [{ value: child.props.value, label: child.props.children }];
    }

    return inferSelectItems(child.props.children);
  });
}

interface FormSelectProps extends Omit<
  React.ComponentProps<typeof Select>,
  "value"
> {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  id: string;
  "aria-invalid": boolean;
  "aria-label"?: string;
  className?: string;
}

function FormSelect({
  value,
  onChange,
  onValueChange,
  onBlur,
  placeholder,
  id,
  "aria-invalid": ariaInvalid,
  "aria-label": ariaLabel,
  className,
  children,
  items,
  ...props
}: FormSelectProps) {
  const inferredItems = inferSelectItems(children);

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        onChange(next);
        onValueChange?.(next);
      }}
      items={items ?? inferredItems}
      {...props}
    >
      <SelectTrigger
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        id={id}
        onBlur={onBlur}
      >
        <SelectValue placeholder={placeholder} className={className} />
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}

interface FormSelectFieldProps<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>
  extends
    FormFieldBaseProps<TFieldValues, TName, TTransformedValues>,
    Omit<
      ComponentProps<typeof Select>,
      "name" | "value" | "onChange" | "required"
    > {
  orientation?: FormFieldLayoutProps["orientation"];
  placeholder?: string;
  className?: string;
  fieldClassName?: string;
  "aria-label"?: string;
  children: React.ReactNode;
}

function FormSelectField<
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
  orientation,
  placeholder,
  className,
  fieldClassName,
  children,
  ...inputProps
}: FormSelectFieldProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormFieldController name={name} control={control}>
      {({ value, onChange, ...field }) => (
        <FormFieldLayout
          label={label}
          description={description}
          required={required}
          hideErrors={hideErrors}
          orientation={orientation}
          className={fieldClassName}
        >
          <FormSelect
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            className={className}
            {...field}
            {...inputProps}
          >
            {children}
          </FormSelect>
        </FormFieldLayout>
      )}
    </FormFieldController>
  );
}

export { FormSelectField };
