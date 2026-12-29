"use client";

import { cn } from "@/lib/utils";
import {
  formatDate,
  formatDateRange,
  formatMonthYear,
} from "@/lib/date-format";
import { jsDateToPlainDate } from "@/lib/temporal-conversions";
import { CalendarIcon } from "lucide-react";
import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { DateRange } from "react-day-picker";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type CalendarOwnProps = Omit<
  React.ComponentProps<typeof Calendar>,
  "mode" | "selected" | "onSelect"
>;

export type DatePickerProps = Omit<
  React.ComponentProps<typeof Button>,
  "children" | "id" | "value" | "defaultValue" | "onChange" | "onBlur"
> & {
  /** Controlled value. If provided, component is controlled. */
  value?: Date | null;
  /** Uncontrolled initial value. */
  defaultValue?: Date;
  /** Change handler (fires for both controlled & uncontrolled). */
  onChange?: (date: Date | undefined) => void;
  /** Called when the popover closes. */
  onBlur?: () => void;
  /** Optional id for accessibility wiring. */
  id?: string;
  /** Placeholder text when no date is selected. */
  placeholder?: string;
  /** Custom formatter for the button label. */
  formatDateLabel?: (date: Date) => string;
  /** Pass-through props to the internal Calendar. */
  calendarProps?: CalendarOwnProps;
  /** Shows a "Clear" action inside the field while a date is set. */
  onClear?: () => void;
  /** Accessible name for the Clear action, e.g. "Clear start date". */
  clearLabel?: string;
};

const formatDay = (date: Date) => formatDate(jsDateToPlainDate(date));
const formatDays = (from: Date, to: Date) =>
  formatDateRange(jsDateToPlainDate(from), jsDateToPlainDate(to));

export function DatePicker({
  value,
  defaultValue,
  onChange,
  onBlur,
  id,
  placeholder = "Pick a date",
  disabled,
  className,
  formatDateLabel: formatDateLabelProp = formatDay,
  calendarProps,
  onClear,
  clearLabel = "Clear date",
  ref,
  ...buttonProps
}: DatePickerProps) {
  const isControlled = onChange !== undefined;
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  // Callers (e.g. react-hook-form's field ref) still get the trigger; Clear
  // uses our copy to return focus to it.
  const setTriggerRef = (node: HTMLButtonElement | null) => {
    triggerRef.current = node;
    if (typeof ref === "function") {
      // Pass through a React 19 cleanup so the caller's ref detaches its way.
      const cleanup = ref(node);
      return () => {
        triggerRef.current = null;
        if (typeof cleanup === "function") cleanup();
        else ref(null);
      };
    }
    if (ref) ref.current = node;
    return () => {
      triggerRef.current = null;
      if (ref) ref.current = null;
    };
  };

  const [internal, setInternal] = React.useState<Date | undefined>(
    defaultValue,
  );
  const selected = isControlled ? (value ?? undefined) : internal;

  const setSelected = (next: Date | undefined) => {
    if (!isControlled) setInternal(next);
    onChange?.(next);
  };

  const [previousValue, setPreviousValue] = React.useState(value);
  if (previousValue !== value) {
    setPreviousValue(value);
    if (!isControlled) setInternal(value ?? undefined);
  }

  const label = selected ? formatDateLabelProp(selected) : undefined;

  const clearable = !!onClear && !!selected;

  const picker = (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          ref={setTriggerRef}
          variant="outline"
          id={id}
          disabled={disabled}
          className={cn(
            // Field triggers share the input/select inset, not the button's.
            "justify-start min-w-0 shrink px-2.5 text-base font-normal sm:text-sm",
            !selected && "text-muted-foreground",
            // Keep the label clear of the inline Clear action.
            clearable && "pr-16",
            onClear ? "w-full" : className,
          )}
          {...buttonProps}
        >
          <CalendarIcon className="size-4" />
          <span className="truncate">{label ?? placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(d) => {
            // react-day-picker sends undefined when toggling the same day
            setSelected(d);
            setOpen(false);
          }}
          autoFocus
          captionLayout="dropdown"
          startMonth={new Date(new Date().getFullYear() - 5, 11, 31)}
          endMonth={new Date(new Date().getFullYear() + 5, 11, 31)}
          {...calendarProps}
        />
      </PopoverContent>
    </Popover>
  );

  if (!onClear) return picker;

  // A sibling, not a child: buttons can't nest inside the trigger button.
  return (
    <div className={cn("relative flex min-w-0", className)}>
      {picker}
      {clearable && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="absolute inset-y-0 right-1 my-auto h-7 px-2 font-normal text-muted-foreground hover:text-foreground"
          aria-label={clearLabel}
          onClick={() => {
            if (!isControlled) setInternal(undefined);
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

export type DateRangePickerProps = Omit<
  React.ComponentProps<typeof Button>,
  "children" | "id" | "value" | "defaultValue" | "onChange" | "onBlur"
> & {
  /** Controlled value. If provided, component is controlled. */
  value?: DateRange;
  /** Uncontrolled initial value. */
  defaultValue?: DateRange;
  /** Change handler (fires for both controlled & uncontrolled). */
  onChange?: (range: DateRange | undefined) => void;
  /** Called when the popover closes. */
  onBlur?: () => void;
  /** Optional id for accessibility wiring. */
  id?: string;
  /** Placeholder when no range is selected. */
  placeholder?: string;
  /** Number of months to render in the calendar. */
  numberOfMonths?: number;
  /** Custom formatter for the button label. */
  formatRangeLabel?: (from: Date, to: Date) => string;
  /** Pass-through props to the internal Calendar. */
  calendarProps?: Omit<CalendarOwnProps, "numberOfMonths">;
};

export function DateRangePicker({
  value,
  defaultValue,
  onChange,
  onBlur,
  id,
  placeholder = "Select a date or date range",
  numberOfMonths = 1,
  disabled,
  className,
  formatRangeLabel = formatDays,
  calendarProps,
  ...buttonProps
}: DateRangePickerProps) {
  const isControlled = value !== undefined;
  const [open, setOpen] = React.useState(false);

  const [internal, setInternal] = React.useState<DateRange | undefined>(
    defaultValue,
  );
  const selected = isControlled ? value : internal;

  const setSelected = (next: DateRange | undefined) => {
    if (!isControlled) setInternal(next);
    onChange?.(next);
  };

  const label =
    selected?.from && selected?.to
      ? formatRangeLabel(selected.from, selected.to)
      : undefined;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          id={id}
          disabled={disabled}
          className={cn(
            // Field triggers share the input/select inset, not the button's.
            "justify-start min-w-0 shrink px-2.5 text-base font-normal sm:text-sm",
            !label && "text-muted-foreground",
            className,
          )}
          {...buttonProps}
        >
          <CalendarIcon className="size-4" />
          <span className="truncate">{label ?? placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="range"
          selected={selected}
          onSelect={(r) => setSelected(r)}
          numberOfMonths={numberOfMonths}
          autoFocus
          disabled={disabled}
          captionLayout="dropdown"
          startMonth={new Date(new Date().getFullYear() - 5, 11, 31)}
          endMonth={new Date(new Date().getFullYear() + 5, 11, 31)}
          {...calendarProps}
        />
      </PopoverContent>
    </Popover>
  );
}

export type MonthPickerProps = Omit<
  React.ComponentProps<typeof Button>,
  "children" | "id" | "value" | "defaultValue" | "onChange" | "onBlur"
> & {
  defaultValue?: Date;
  onChange?: (date: Date | undefined) => void;
  onBlur?: () => void;
  id?: string;
  placeholder?: string;
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function MonthPicker({
  defaultValue,
  onChange,
  onBlur,
  id,
  placeholder = "Pick a month",
  disabled,
  className,
  ...buttonProps
}: MonthPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState(defaultValue);

  const [year, setYear] = React.useState(new Date().getFullYear());
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (open && !wasOpen.current && selected) {
      setYear(selected.getFullYear());
    }
    wasOpen.current = open;
  }, [open, selected]);

  const onSelect = (month: number) => {
    const next =
      selected?.getFullYear() === year && selected.getMonth() === month
        ? undefined
        : new Date(year, month, 1);

    setSelected(next);
    onChange?.(next);
    // setOpen(false);
  };

  const label = selected
    ? formatMonthYear(jsDateToPlainDate(selected))
    : undefined;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          id={id}
          disabled={disabled}
          className={cn(
            // Field triggers share the input/select inset, not the button's.
            "justify-start min-w-0 shrink px-2.5 text-base font-normal sm:text-sm",
            !label && "text-muted-foreground",
            className,
          )}
          {...buttonProps}
        >
          <CalendarIcon className="size-4" />
          <span className="truncate">{label ?? placeholder}</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-64 p-3" align="start">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setYear((year) => year - 1)}
          >
            <ChevronLeft></ChevronLeft>
          </Button>

          <span className="font-medium">{year}</span>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setYear((year) => year + 1)}
          >
            <ChevronRight></ChevronRight>
          </Button>
        </div>

        {/* Month grid */}
        <div className="grid grid-cols-3 gap-2">
          {MONTHS.map((m, idx) => {
            const isSelected =
              selected?.getFullYear() === year && selected.getMonth() === idx;

            return (
              <Button
                key={m}
                variant={isSelected ? "outline" : "ghost"}
                className={cn("h-9", isSelected && "border-primary")}
                onClick={() => onSelect(idx)}
              >
                {m}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export {
  DatePicker as DateInput,
  DateRangePicker as DateRangeInput,
  MonthPicker as MonthInput,
};
