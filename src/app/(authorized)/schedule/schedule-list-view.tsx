"use client";

import { CalendarView } from "@/components/fullcalendar";
import { useScheduleListScroll } from "@/components/schedule/hooks/use-schedule-list-scroll";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { useCurrentTime } from "@/hooks/use-current-time";
import { groupByDay } from "@/lib/group-by-day";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import type { PluginInput } from "@fullcalendar/react";
import { useMemo } from "react";

export function ScheduleListView() {
  const { shifts, isLoadingShifts, openAsideFor } = useSchedulePage();
  const { syncCalendarDate } = useScheduleNavigation();

  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();

  const dayGroups = useMemo(
    () => groupByDay(shifts, (shift) => shift.startAt, timeZone),
    [shifts, timeZone],
  );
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
          today={now.toZonedDateTimeISO(timeZone).toPlainDate()}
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
                  shift.startAt.toZonedDateTimeISO(timeZone).toPlainDate(),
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
