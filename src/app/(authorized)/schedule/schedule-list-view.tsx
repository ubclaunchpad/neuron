"use client";

import { CalendarView } from "@/components/fullcalendar";
import { ListStateWrapper } from "@/components/members/list";
import { useScheduleListScroll } from "@/components/schedule/hooks/use-schedule-list-scroll";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { TypographyTitle } from "@/components/ui/typography";
import { formatDayHeading } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import type { ListShift } from "@/models/shift";
import type { PluginInput } from "@fullcalendar/react";
import { useMemo } from "react";

type DayGroup = { date: Temporal.PlainDate; shifts: ListShift[] };

function groupByDay(shifts: ListShift[]): DayGroup[] {
  const tz = Temporal.Now.timeZoneId();
  const groups = new Map<string, DayGroup>();

  shifts.forEach((shift) => {
    const start = shift.startAt.toZonedDateTimeISO(tz).toPlainDate();
    const key = start.toString();
    const group = groups.get(key) ?? { date: start, shifts: [] };
    group.shifts.push(shift);
    groups.set(key, group);
  });

  return Array.from(groups.values()).sort((a, b) =>
    Temporal.PlainDate.compare(a.date, b.date),
  );
}

export function ScheduleListView() {
  const { selectedDate, dateSelectionId } = useScheduleNavigation();
  const { shifts, isLoadingShifts, dateRange, isShiftsReady } =
    useSchedulePage();

  const dayGroups = useMemo(() => groupByDay(shifts), [shifts]);
  const dates = useMemo(
    () => dayGroups.map((group) => group.date),
    [dayGroups],
  );
  const rootRef = useScheduleListScroll({
    selectedDate,
    selectionId: dateSelectionId,
    dates,
    dateRange,
    isReady: isShiftsReady,
  });
  const today = Temporal.Now.plainDateISO();

  return (
    <div ref={rootRef} data-schedule-list className="w-full px-10">
      <div className="mx-auto max-w-3xl py-4">
        <div className="space-y-4 pb-18">
          {isLoadingShifts && (
            <SkeletonListGroup
              containerClassName="space-y-3"
              titleContainerClassName="pt-3 pb-2"
              titleClassName="h-6 w-31"
              itemContainerClassName="flex flex-col gap-3 px-5"
              itemRenderer={() => <ShiftItemSkeleton />}
            />
          )}

          {!isLoadingShifts && dayGroups.length === 0 && (
            <ListStateWrapper>No shifts found.</ListStateWrapper>
          )}

          {dayGroups.map((group) => {
            const groupIsToday = group.date.equals(today);
            return (
              <section
                key={group.date.toString()}
                data-schedule-date={group.date.toString()}
                className="space-y-3"
              >
                <div className="pt-3 pb-2">
                  <TypographyTitle
                    className={cn("text-md", groupIsToday && "text-primary")}
                  >
                    {formatDayHeading(group.date)}
                    {groupIsToday && " | Today"}
                  </TypographyTitle>
                </div>
                <div className="flex flex-col gap-3 px-5">
                  {group.shifts.map((shift) => (
                    <ShiftItem key={shift.id} shift={shift} />
                  ))}
                </div>
              </section>
            );
          })}

          {!isLoadingShifts && dayGroups.length > 0 && (
            <ListStateWrapper>No more results</ListStateWrapper>
          )}
        </div>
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
