"use client";

import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { SLOTS_PER_DAY } from "@/constants";
import { formatTimeRange } from "@/lib/schedule-fmt";
import {
  copyDay,
  getDayRanges,
  setDayRanges,
  slotTime,
  type SlotRange,
} from "@/utils/availabilityUtils";
import { Plus, X } from "lucide-react";
import { useId, useRef } from "react";
import { flushSync } from "react-dom";
import { CopyDayPopover } from "./copy-day-popover";
import { moveStart, nextRange } from "./day-hours";
import { WEEK_DAYS } from "./week-days";

/** e.g. "1:00 PM". The end of the day is "Midnight", so a range to it doesn't
 * read as ending where the day starts (12:00 AM). */
function formatSlot(slot: number): string {
  if (slot === SLOTS_PER_DAY) return "Midnight";
  const time = slotTime(slot);
  return formatTimeRange(time, time);
}

const timeOptions = Array.from({ length: SLOTS_PER_DAY + 1 }, (_, slot) => ({
  value: String(slot),
  label: formatSlot(slot),
}));

function TimeSelect({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (slot: number) => void;
}) {
  const items = timeOptions.slice(min, max + 1);
  return (
    <Select
      items={items}
      value={String(value)}
      // Ignore a cleared value: Number("") would be midnight.
      onValueChange={(next) => {
        if (next) onChange(Number(next));
      }}
    >
      <SelectTrigger aria-label={label} className="min-w-30 flex-1">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DayRow({
  day,
  dayName,
  slots,
  onChange,
}: {
  day: number;
  dayName: string;
  slots: string;
  onChange: (slots: string) => void;
}) {
  const switchId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const ranges = getDayRanges(slots, day);
  const addition = nextRange(ranges);
  const isAvailable = ranges.length > 0;
  const setRanges = (next: SlotRange[]) =>
    onChange(setDayRanges(slots, day, next));

  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex h-9 items-center gap-3">
        <Switch
          id={switchId}
          checked={isAvailable}
          onCheckedChange={(checked) =>
            setRanges(checked && addition ? [addition] : [])
          }
        />
        <FieldLabel htmlFor={switchId}>{dayName}</FieldLabel>
      </div>

      <div className="flex gap-2">
        <SimpleTooltip content="Add hours">
          <Button
            variant="outline"
            size="icon"
            ref={addRef}
            aria-label={`Add ${dayName} hours`}
            disabled={!addition}
            onClick={() => addition && setRanges([...ranges, addition])}
          >
            <Plus />
          </Button>
        </SimpleTooltip>
        <CopyDayPopover
          day={day}
          dayName={dayName}
          disabled={!isAvailable}
          onCopy={(days) => onChange(copyDay(slots, day, days))}
        />
      </div>

      {/* Times sit under the day, full width, at every size: the settings
          panel is too narrow for a day, two times and actions on one line. */}
      {isAvailable && (
        <div className="col-span-2 flex min-w-0 flex-col gap-2">
          {ranges.map((range, index) => {
            // Several ranges need telling apart by screen readers.
            const rangeName =
              ranges.length > 1 ? `${dayName} range ${index + 1}` : dayName;
            const replaceRange = (next: SlotRange) =>
              setRanges(
                ranges.map((other) => (other === range ? next : other)),
              );
            // Ranges keep a free slot between them: touching ones would merge,
            // removing the range being edited from under the keyboard.
            const floor = index > 0 ? ranges[index - 1]!.end + 1 : 0;
            const next = ranges[index + 1];
            const limit = next ? next.start - 1 : SLOTS_PER_DAY;
            return (
              // The remove button wraps below the times first. Only when two
              // times that fit "12:30 PM" don't fit side by side, as at 320px,
              // does "to" wrap under "from".
              <div key={index} className="flex flex-wrap items-center gap-1">
                <div className="flex min-w-[min(100%,15.5rem)] flex-1 flex-wrap gap-1">
                  <TimeSelect
                    label={`${rangeName} from`}
                    value={range.start}
                    min={floor}
                    // Any start that leaves room before the limit, so an
                    // evening can be picked without changing the end first.
                    max={limit - 1}
                    onChange={(start) =>
                      replaceRange(moveStart(range, start, limit))
                    }
                  />
                  <TimeSelect
                    label={`${rangeName} to`}
                    value={range.end}
                    min={range.start + 1}
                    max={limit}
                    onChange={(end) => replaceRange({ ...range, end })}
                  />
                </div>
                {/* A lone range is removed with the day's switch, which keeps
                  room for the times on narrow screens. */}
                {ranges.length > 1 && (
                  <SimpleTooltip content="Remove">
                    <Button
                      className="ml-auto"
                      variant="ghost-muted"
                      size="icon"
                      aria-label={`Remove ${dayName} ${formatSlot(range.start)} to ${formatSlot(range.end)}`}
                      onClick={() => {
                        // The button goes with its range: keep focus in the day.
                        flushSync(() =>
                          setRanges(ranges.filter((other) => other !== range)),
                        );
                        addRef.current?.focus();
                      }}
                    >
                      <X />
                    </Button>
                  </SimpleTooltip>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Pick times day by day, as separate ranges that never touch. */
export function WeeklyHours({
  slots,
  onChange,
}: {
  slots: string;
  onChange: (slots: string) => void;
}) {
  return (
    <div className="divide-y">
      {WEEK_DAYS.map(({ day, name }) => (
        <DayRow
          key={day}
          day={day}
          dayName={name}
          slots={slots}
          onChange={onChange}
        />
      ))}
    </div>
  );
}
