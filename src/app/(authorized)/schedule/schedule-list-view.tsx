"use client";

import { CalendarView } from "@/components/fullcalendar";
import { useScheduleListScroll } from "@/components/schedule/hooks/use-schedule-list-scroll";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import {
  DayGroupedList,
  type DayGroup,
} from "@/components/ui/day-grouped-list";
import { Temporal } from "@/lib/temporal";
import type { ListShift } from "@/models/shift";
import type { PluginInput } from "@fullcalendar/react";
import { useMemo } from "react";

function groupByDay(shifts: ListShift[]): DayGroup<ListShift>[] {
  const tz = Temporal.Now.timeZoneId();
  const groups = new Map<
    string,
    { date: Temporal.PlainDate; items: ListShift[] }
  >();

  shifts.forEach((shift) => {
    const start = shift.startAt.toZonedDateTimeISO(tz).toPlainDate();
    const key = start.toString();
    const group = groups.get(key) ?? { date: start, items: [] };
    group.items.push(shift);
    groups.set(key, group);
  });

  return Array.from(groups.values()).sort((a, b) =>
    Temporal.PlainDate.compare(a.date, b.date),
  );
}

export function ScheduleListView() {
  const { shifts, isLoadingShifts, openAsideFor } = useSchedulePage();
  const { syncCalendarDate } = useScheduleNavigation();

  const dayGroups = useMemo(() => groupByDay(shifts), [shifts]);
  const dates = useMemo(
    () => dayGroups.map((group) => group.date),
    [dayGroups],
  );
  const rootRef = useScheduleListScroll(dates);

  return (
    <div ref={rootRef} className="w-full px-(--page-gutter)">
      <div className="mx-auto max-w-3xl pt-4 pb-22">
        <DayGroupedList
          groups={dayGroups}
          isLoading={isLoadingShifts}
          renderSkeleton={() => <ShiftItemSkeleton />}
          emptyMessage="No shifts found."
          getSectionProps={(date) => ({
            "data-schedule-date": date.toString(),
          })}
          renderItem={(shift) => (
            <ShiftItem
              key={shift.id}
              shift={shift}
              onOpen={(shiftId) => {
                openAsideFor(shiftId);
                syncCalendarDate(
                  shift.startAt
                    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
                    .toPlainDate(),
                  { history: "replace", scroll: false },
                );
              }}
            />
          )}
        />
      </div>
    </div>
  );
}

export const scheduleListPlugin: PluginInput = {
  name: "schedule-list",
  views: {
    [CalendarView.List]: {
      duration: { months: 1 },
      className:
        "flex-1 min-h-0 h-full overflow-y-auto [scrollbar-gutter:stable_both-edges]",
      content: () => <ScheduleListView />,
    },
  },
};
