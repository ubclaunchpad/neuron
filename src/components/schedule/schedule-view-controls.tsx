"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CalendarDays, Menu } from "lucide-react";
import { useScheduleView, type SchedulePeriod } from "./use-schedule-view";

export function ScheduleViewControls() {
  const { period, layout, setPeriod, setLayout } = useScheduleView();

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
          {(
            [
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ] as const
          ).map(({ value, label }) => (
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
          value && void setLayout(value as "list" | "calendar")
        }
      >
        <ToggleGroupItem
          value="list"
          aria-label="List layout"
          title="List layout"
          className="size-9 p-0"
        >
          <Menu />
        </ToggleGroupItem>
        <ToggleGroupItem
          value="calendar"
          aria-label="Calendar layout"
          title="Calendar layout"
          className="size-9 p-0"
        >
          <CalendarDays />
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
