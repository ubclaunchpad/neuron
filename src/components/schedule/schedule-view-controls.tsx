"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatWeekLabel } from "@/lib/schedule-window";
import { CalendarDays, Menu } from "lucide-react";
import {
  useScheduleNavigation,
  type ScheduleLayout,
  type SchedulePeriod,
} from "./schedule-navigation-context";

export function ScheduleViewControls() {
  const { period, layout, dayCount, setPeriod, setLayout } =
    useScheduleNavigation();
  const periodOptions: { value: SchedulePeriod; label: string }[] = [
    { value: "day", label: "Day" },
    { value: "week", label: formatWeekLabel(dayCount) },
    { value: "month", label: "Month" },
  ];

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {layout === "calendar" && (
        <ToggleGroup
          type="single"
          variant="tab"
          size="sm"
          aria-label="Schedule date range"
          value={period}
          onValueChange={(value) => value && setPeriod(value as SchedulePeriod)}
        >
          {periodOptions.map(({ value, label }) => (
            // Speech control users say the visible text, so the name keeps it.
            <ToggleGroupItem
              key={value}
              value={value}
              aria-label={`${label} view`}
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <ToggleGroup
        type="single"
        variant="tab"
        size="sm"
        aria-label="Schedule layout"
        value={layout}
        onValueChange={(value) => value && setLayout(value as ScheduleLayout)}
      >
        <ToggleGroupItem value="list" aria-label="List layout">
          <Menu />
        </ToggleGroupItem>
        <ToggleGroupItem value="calendar" aria-label="Calendar layout">
          <CalendarDays />
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
