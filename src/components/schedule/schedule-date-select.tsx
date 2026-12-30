"use client";

import { FIRST_DAY_OF_WEEK } from "@/components/fullcalendar";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCurrentTime } from "@/hooks/use-current-time";
import {
  formatDate,
  formatMonthYear,
  formatShortDate,
} from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { ChevronsUpDown } from "lucide-react";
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
  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();
  const pickerDate = toPickerDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 justify-between"
            aria-label={`Choose date, ${formatDate(value)}`}
          />
        }
      >
        <span className="hidden truncate font-normal sm:inline">
          {showDay ? formatDate(value) : formatMonthYear(value)}
        </span>
        <span className="truncate font-normal sm:hidden">
          {showDay ? formatShortDate(value) : formatMonthYear(value)}
        </span>
        <ChevronsUpDown className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent padding="none" className="w-auto" align="start">
        <Calendar
          mode="single"
          required
          selected={pickerDate}
          today={toPickerDate(now.toZonedDateTimeISO(timeZone).toPlainDate())}
          defaultMonth={pickerDate}
          weekStartsOn={FIRST_DAY_OF_WEEK}
          autoFocus
          captionLayout="dropdown"
          startMonth={toPickerDate(
            value.subtract({ years: 10 }).with({ month: 1, day: 1 }),
          )}
          endMonth={toPickerDate(
            value.add({ years: 10 }).with({ month: 12, day: 31 }),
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
