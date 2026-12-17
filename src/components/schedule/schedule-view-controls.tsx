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
    <div className="self-justify-end mr-4 flex items-center gap-3">
      {layout === "calendar" && (
        <ToggleGroup
          type="single"
          variant="outline"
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
        variant="outline"
        aria-label="Schedule layout"
        value={layout}
        onValueChange={(value) =>
          value && void setLayout(value as ScheduleLayout)
        }
      >
        <SimpleTooltip content="List layout">
          <ToggleGroupItem value="list" aria-label="List layout" size="icon">
            <Menu />
          </ToggleGroupItem>
        </SimpleTooltip>
        <SimpleTooltip content="Calendar layout">
          <ToggleGroupItem
            value="calendar"
            aria-label="Calendar layout"
            size="icon"
          >
            <CalendarDays />
          </ToggleGroupItem>
        </SimpleTooltip>
      </ToggleGroup>
    </div>
  );
}
