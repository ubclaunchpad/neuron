"use client";

import { FIRST_DAY_OF_WEEK } from "@/components/fullcalendar";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  formatDate,
  formatMonthYear,
  formatShortDate,
} from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

// react-day-picker consumes local JS dates; the schedule keeps plain dates.
function toPickerDate(date: Temporal.PlainDate) {
  const result = new Date(date.year, date.month - 1, date.day, 12);
  result.setFullYear(date.year);
  return result;
}

export function ScheduleDateSelect({
  value,
  onValueChange,
  showDay = false,
}: {
  value: Temporal.PlainDate;
  onValueChange: (date: Temporal.PlainDate) => void;
  showDay?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pickerDate = toPickerDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          className="min-w-0 justify-between px-4 font-normal shadow-none"
          aria-label={`Choose date, ${formatDate(value)}`}
        >
          <span className="hidden truncate sm:inline">
            {showDay ? formatDate(value) : formatMonthYear(value)}
          </span>
          <span className="truncate sm:hidden">
            {showDay ? formatShortDate(value) : formatMonthYear(value)}
          </span>
          <ChevronDown
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          selected={pickerDate}
          defaultMonth={pickerDate}
          weekStartsOn={FIRST_DAY_OF_WEEK}
          autoFocus
          captionLayout="dropdown"
          startMonth={toPickerDate(
            value.with({
              year: Math.max(0, value.year - 10),
              month: 1,
              day: 1,
            }),
          )}
          endMonth={toPickerDate(
            value.with({
              year: Math.min(9999, value.year + 10),
              month: 12,
              day: 31,
            }),
          )}
          className="[--cell-size:--spacing(9)]"
          onSelect={(date) => {
            if (!date) return;
            onValueChange(
              Temporal.PlainDate.from({
                year: date.getFullYear(),
                month: date.getMonth() + 1,
                day: date.getDate(),
              }),
            );
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
