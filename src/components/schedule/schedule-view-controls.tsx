"use client";

import { SimpleTooltip } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CalendarDays, Menu } from "lucide-react";
import {
  useScheduleNavigation,
  type ScheduleLayout,
  type SchedulePeriod,
} from "./schedule-navigation-context";

const PERIOD_OPTIONS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const satisfies { value: SchedulePeriod; label: string }[];

export function ScheduleViewControls() {
  const { period, layout, setPeriod, setLayout } = useScheduleNavigation();

  return (
    <div className="flex items-center gap-2">
      {layout === "calendar" && (
        <ToggleGroup
          type="single"
          variant="tab"
          size="sm"
          aria-label="Schedule date range"
          value={period}
          onValueChange={(value) =>
            value && void setPeriod(value as SchedulePeriod)
          }
        >
          {PERIOD_OPTIONS.map(({ value, label }) => (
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
        onValueChange={(value) =>
          value && void setLayout(value as ScheduleLayout)
        }
      >
        <SimpleTooltip content="List layout">
          <ToggleGroupItem value="list" aria-label="List layout">
            <Menu />
          </ToggleGroupItem>
        </SimpleTooltip>
        <SimpleTooltip content="Calendar layout">
          <ToggleGroupItem value="calendar" aria-label="Calendar layout">
            <CalendarDays />
          </ToggleGroupItem>
        </SimpleTooltip>
      </ToggleGroup>
    </div>
  );
}
