import { isReactNodeNullthy } from "@/lib/nullthy";
import { wrapIfNotArray } from "@/utils/arrayUtils";
import type { VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  type fieldVariants,
} from "../ui/field";
import { LabelRequiredMarker } from "../ui/label";
import { useFormFieldContext } from "./FormField";

export interface FormFieldLayoutProps {
  label?: React.ReactNode;
  labelWeight?: ComponentProps<typeof FieldLabel>["weight"];
  description?: React.ReactNode;
  required?: boolean;
  hideErrors?: boolean;
  orientation?: VariantProps<typeof fieldVariants>["orientation"];
  controlFirst?: boolean;
  children: React.ReactNode;
  className?: string;
}

function FormFieldLayout({
  label,
  labelWeight,
  description,
  required,
  orientation,
  controlFirst,
  children,
  hideErrors,
  className,
}: FormFieldLayoutProps) {
  const labelElement = label && (
    <FormLabel required={required} weight={labelWeight}>
      {label}
    </FormLabel>
  );

  const descriptionElement = description && (
    <FieldDescription>{description}</FieldDescription>
  );

  if (controlFirst) {
    return (
      <FormField orientation={orientation} className={className}>
        {children}
        <FormContent>
          {labelElement}
          {descriptionElement}
          <FormError hideErrors={hideErrors} />
        </FormContent>
      </FormField>
    );
  }

  return (
    <FormField orientation={orientation} className={className}>
      <FormContent>
        {labelElement}
        {descriptionElement}
      </FormContent>
      {children}
      <FormError hideErrors={hideErrors} />
    </FormField>
  );
}

function FormField(props: React.ComponentProps<typeof Field>) {
  const { fieldState } = useFormFieldContext();
  return <Field data-invalid={fieldState.invalid} {...props} />;
}

function FormContent(props: React.ComponentProps<typeof FieldContent>) {
  return !isReactNodeNullthy(props.children) ? (
    <FieldContent {...props} />
  ) : null;
}

function FormLabel({
  children,
  required,
  ...props
}: React.ComponentProps<typeof FieldLabel> & {
  required?: boolean;
}) {
  const { field } = useFormFieldContext();

  return (
    <FieldLabel htmlFor={field.id} {...props}>
      <span>
        {children}
        {required && (
          <>
            {" "}
            <LabelRequiredMarker />
          </>
        )}
      </span>
    </FieldLabel>
  );
}

function FormDescription({ children }: { children: React.ReactNode }) {
  return <FieldDescription>{children}</FieldDescription>;
}

type FieldErrorsType = ComponentProps<typeof FieldError>["errors"];

function FormError({
  hideErrors,
  errors,
}: {
  hideErrors?: boolean;
  errors?: FieldErrorsType;
}) {
  const { fieldState } = useFormFieldContext();
  if (
    hideErrors ||
    (!fieldState.invalid && !wrapIfNotArray(errors).filter((e) => !!e).length)
  ) {
    return null;
  }
  return <FieldError errors={errors ?? fieldState.error} />;
}

export {
  FormContent,
  FormDescription,
  FormError,
  FormField,
  FormFieldLayout,
  FormLabel,
};
