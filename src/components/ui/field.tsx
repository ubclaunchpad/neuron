"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { useMemo } from "react";

import { Label, useLabelWeight } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { wrapIfNotArray } from "@/utils/arrayUtils";
import { CircleAlert } from "lucide-react";

function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        "flex min-w-0 flex-col gap-4",
        "has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className,
      )}
      {...props}
    />
  );
}

function FieldLegend({
  className,
  variant = "legend",
  ...props
}: React.ComponentProps<"legend"> & { variant?: "legend" | "label" }) {
  const labelWeight = useLabelWeight();
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        "mb-2 text-sm",
        variant === "label" && "leading-snug",
        variant === "legend"
          ? "font-semibold"
          : labelWeight === 500
            ? "font-medium"
            : "font-normal",
        className,
      )}
      {...props}
    />
  );
}

function FieldGroup({
  className,
  spacing = "default",
  ...props
}: React.ComponentProps<"div"> & { spacing?: "default" | "compact" }) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col",
        spacing === "compact" ? "gap-3" : "gap-4",
        className,
      )}
      {...props}
    />
  );
}

export const fieldVariants = cva("group/field flex w-full gap-2 min-w-0", {
  variants: {
    orientation: {
      vertical: ["flex-col [&>*]:w-full [&>.sr-only]:w-auto"],
      horizontal: [
        "flex-row items-center",
        "[&>[data-slot=field-label]]:flex-auto",
        "has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-[0.2em] has-[>[role=checkbox],[role=radio]]:items-start",
      ],
      responsive: [
        "@md/field-group:flex-row @md/field-group:items-center @md/field-group:[&>*]:w-auto flex-col [&>*]:w-full [&>.sr-only]:w-auto",
        "@md/field-group:[&>[data-slot=field-label]]:flex-auto",
        "@md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-[0.2em]",
      ],
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

function Field({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof fieldVariants>) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  );
}

function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn(
        "group/field-content flex flex-col gap-1 leading-snug",
        className,
      )}
      {...props}
    />
  );
}

function FieldLabel({
  className,
  ...props
}: React.ComponentProps<typeof Label>) {
  return (
    <Label
      data-slot="field-label"
      className={cn(
        "group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border [&>[data-slot=field]]:p-4",
        "has-data-[state=checked]:bg-primary/5 has-data-[state=checked]:border-primary dark:has-data-[state=checked]:bg-primary/10",
        className,
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  const labelWeight = useLabelWeight();
  return (
    <div
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-2 text-sm leading-snug group-data-[disabled=true]/field:opacity-50",
        labelWeight === 500 ? "font-medium" : "font-normal",
        className,
      )}
      {...props}
    />
  );
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="field-description"
      className={cn(
        "text-muted-foreground text-xs font-normal leading-normal group-has-[[data-orientation=horizontal]]/field:text-balance",
        "[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4",
        className,
      )}
      {...props}
    />
  );
}

function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        "relative my-2 text-sm",
        children ? "h-5" : "h-px",
        className,
      )}
      {...props}
    >
      <Separator
        className={children ? "absolute inset-x-0 top-1/2" : undefined}
      />
      {children && (
        <span
          className="bg-background text-muted-foreground relative mx-auto block w-fit px-2"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  );
}

function FieldError({
  className,
  children,
  errors,
  icon: Icon = CircleAlert,
  ...props
}: React.ComponentProps<"div"> & {
  errors?:
    | Array<{ message?: string } | undefined>
    | { message?: string }
    | undefined;
  icon?: React.ElementType;
}) {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors || (Array.isArray(errors) && errors.length === 0)) {
      return null;
    }

    const messages = wrapIfNotArray(errors).flatMap((error) =>
      error?.message ? [error.message] : [],
    );
    if (messages.length === 0) return null;

    return (
      <div className="flex items-start gap-1">
        {/* Align the icon with the first 16px line, even when the message wraps. */}
        <Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
        {messages.length === 1 ? (
          <span className="min-w-0">{messages[0]}</span>
        ) : (
          <ul role="list" className="min-w-0 space-y-1">
            {messages.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }, [children, errors, Icon]);

  if (!content) return null;

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn(
        "text-destructive text-xs leading-4 font-normal",
        className,
      )}
      {...props}
    >
      {content}
    </div>
  );
}

function ReadonlyField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Field className="gap-1.5" orientation="horizontal">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex h-9 items-center rounded-md px-3 text-sm text-foreground overflow-hidden">
        {children}
      </div>
    </Field>
  );
}

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
  ReadonlyField,
};
