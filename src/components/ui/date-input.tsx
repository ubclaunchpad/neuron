"use client";

import { formatDate, formatDateRange } from "@/lib/date-format";
import { jsDateToPlainDate } from "@/lib/temporal-conversions";
import { cn } from "@/lib/utils";
import { CalendarIcon } from "lucide-react";
import * as React from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type DateFieldProps = Omit<
  React.ComponentProps<typeof Button>,
  "children" | "value" | "defaultValue" | "onChange" | "onBlur"
> & {
  /** Placeholder text when no date is selected. */
  placeholder?: string;
  /** Called when the popover closes. */
  onBlur?: () => void;
};

/** The field-styled button and calendar popover behind every date field. */
function CalendarPopover({
  label,
  placeholder,
  open,
  onOpenChange,
  onBlur,
  triggerRef,
  className,
  children,
  ...buttonProps
}: DateFieldProps & {
  label: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef?: React.Ref<HTMLButtonElement>;
  children: React.ReactNode;
}) {
  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) onBlur?.();
      }}
    >
      <PopoverTrigger
        ref={triggerRef}
        render={
          <Button
            variant="outline"
            className={cn(
              // Field triggers share the input/select inset, not the button's.
              "justify-start min-w-0 shrink px-2.5 text-base font-normal sm:text-sm",
              !label && "text-muted-foreground",
              className,
            )}
            {...buttonProps}
          />
        }
      >
        <CalendarIcon className="size-4" />
        <span className="truncate">{label ?? placeholder}</span>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto overflow-hidden"
        padding="none"
        align="start"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

const formatDay = (date: Date) => formatDate(jsDateToPlainDate(date));

export function DateInput({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  className,
  formatDateLabel = formatDay,
  calendarProps,
  onClear,
  clearLabel = "Clear date",
  ...fieldProps
}: DateFieldProps & {
  value: Date | null | undefined;
  onChange?: (date: Date | undefined) => void;
  /** How the chosen date reads in the field. */
  formatDateLabel?: (date: Date) => string;
  /** Pass-through props to the internal Calendar. */
  calendarProps?: Omit<
    React.ComponentProps<typeof Calendar>,
    "mode" | "selected" | "onSelect"
  >;
  /** Shows a "Clear" action inside the field while a date is set. */
  onClear?: () => void;
  /** Accessible name for the Clear action, e.g. "Clear start date". */
  clearLabel?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const selected = value ?? undefined;
  const clearable = !!onClear && !!selected;

  const picker = (
    <CalendarPopover
      {...fieldProps}
      label={selected && formatDateLabel(selected)}
      placeholder={placeholder}
      open={open}
      onOpenChange={setOpen}
      triggerRef={triggerRef}
      disabled={disabled}
      className={cn(
        // Keep the label clear of the inline Clear action.
        clearable && "pr-16",
        onClear ? "w-full" : className,
      )}
    >
      <Calendar
        mode="single"
        selected={selected}
        onSelect={(date) => {
          // react-day-picker sends undefined when toggling the same day
          onChange?.(date);
          setOpen(false);
        }}
        autoFocus
        captionLayout="dropdown"
        {...calendarProps}
      />
    </CalendarPopover>
  );

  if (!onClear) return picker;

  // A sibling, not a child: buttons can't nest inside the trigger button.
  return (
    <div className={cn("relative flex min-w-0", className)}>
      {picker}
      {clearable && (
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="absolute inset-y-0 right-1 my-auto h-7 px-2 font-normal text-muted-foreground hover:text-foreground"
          aria-label={clearLabel}
          onClick={() => {
            onClear();
            // Clearing unmounts this button; keep focus in the field.
            triggerRef.current?.focus();
          }}
        >
          Clear
        </Button>
      )}
    </div>
  );
}

export function DateRangeInput({
  value,
  onChange,
  placeholder = "Select a date or date range",
  today,
  ...fieldProps
}: DateFieldProps & {
  value: DateRange | undefined;
  onChange: (range: DateRange | undefined) => void;
  /** The day to mark as today, if it isn't the browser's. */
  today?: Date;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <CalendarPopover
      {...fieldProps}
      label={
        value?.from && value.to
          ? formatDateRange(
              jsDateToPlainDate(value.from),
              jsDateToPlainDate(value.to),
            )
          : undefined
      }
      placeholder={placeholder}
      open={open}
      onOpenChange={setOpen}
    >
      <Calendar
        mode="range"
        selected={value}
        onSelect={onChange}
        autoFocus
        captionLayout="dropdown"
        today={today}
      />
    </CalendarPopover>
  );
}
