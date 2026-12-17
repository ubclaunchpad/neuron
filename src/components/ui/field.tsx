"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { useMemo } from "react";

import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { wrapIfNotArray } from "@/utils/arrayUtils";
import { CircleAlert } from "lucide-react";

function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        // Section fieldsets keep their content close to the heading block
        // (heading → 4px → description → 12px → content). A fieldset whose
        // legend is label-styled stands in for one field, so it uses the
        // field's label → control → helper rhythm instead.
        "flex min-w-0 flex-col gap-3",
        "has-[>[data-slot=field-legend][data-variant=label]]:gap-2",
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
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        // A rendered legend is not a flex item, so the fieldset gap never
        // applies to it; its margin is the only space before the content.
        // A description directly under it reads as the heading's subtitle.
        "mb-2 text-sm has-[+[data-slot=field-description]]:mb-1",
        // Line heights follow the type role, not the font size: label-styled
        // legends match labels (16px); section headings get 20px.
        variant === "label" ? "leading-4" : "leading-5",
        variant === "legend" ? "font-semibold" : "font-medium",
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
        spacing === "compact" ? "gap-3" : "gap-5",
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
        // Setting rows (text first, control after): the switch lines up with
        // the title, and the control sits further from the text.
        "has-[>[role=switch]]:items-start has-[>[data-slot=field-content]:first-child]:gap-4",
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
      className={cn("group/field-content flex flex-col gap-1", className)}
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
        "group/field-label peer/field-label flex w-fit gap-2 leading-4 group-data-[disabled=true]/field:opacity-50",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border [&>[data-slot=field]]:p-4",
        "has-data-[state=checked]:bg-primary/5 has-data-[state=checked]:border-primary dark:has-data-[state=checked]:bg-primary/10",
        className,
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        // Titles a setting row (switch or action on the right), so it matches
        // section headings rather than field labels.
        "flex w-fit items-center gap-2 text-sm leading-4 font-semibold group-data-[disabled=true]/field:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

function FieldDescription({
  className,
  variant = "helper",
  ...props
}: React.ComponentProps<"p"> & {
  /** `subtitle` for text under a heading the field system doesn't own,
   * such as an accordion trigger. Legends and labels get it automatically. */
  variant?: "helper" | "subtitle";
}) {
  return (
    <p
      data-slot="field-description"
      data-variant={variant}
      className={cn(
        "text-muted-foreground text-xs font-normal leading-4 group-has-[[data-orientation=horizontal]]/field:text-balance",
        // Under a label or heading it is the field's subtitle (14px); only
        // text placed under a control stays at helper size (12px).
        // Row subtitles are tight (17.5px); section subtitles get 20px.
        "[[data-slot=field-content]>&]:text-sm [[data-slot=field-content]>&]:leading-tight",
        "[[data-slot=field-legend][data-variant=label]+&]:text-sm [[data-slot=field-legend][data-variant=label]+&]:leading-tight",
        "[[data-slot=field-legend][data-variant=legend]+&]:text-sm [[data-slot=field-legend][data-variant=legend]+&]:leading-5",
        variant === "subtitle" && "text-sm leading-5",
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
        // No margin: the surrounding group gap already spaces the divider.
        "relative text-sm",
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
