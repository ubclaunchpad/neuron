"use client";

import { formatDayHeading } from "@/lib/date-format";
import { Temporal, jsDateToInstant } from "@/lib/temporal";
import { ListLoadingState, ListStateWrapper } from "@/components/members/list";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { ShiftItem } from "@/components/schedule/shift-item";
import { TypographyTitle } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { ListShift } from "@/models/shift";
import { useMemo } from "react";
import { useSchedulePage } from "../../../components/schedule/schedule-page-context";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";

type StatusFilter = "all" | "mine" | "requested" | "needs";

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

export function ScheduleListView({ className }: { className?: string }) {
  const statusFilter: StatusFilter = "all";
  const { selectedDate } = useSchedulePage();

  const { rangeStart, rangeEnd, targetYear, targetMonth } = useMemo(() => {
    const tz = Temporal.Now.timeZoneId();
    const zdt = jsDateToInstant(selectedDate).toZonedDateTimeISO(tz);
    const start = zdt.with({ day: 1 }).startOfDay();
    const end = start.add({ months: 1 }).subtract({ milliseconds: 1 });
    return {
      rangeStart: start.toInstant(),
      rangeEnd: end.toInstant(),
      targetYear: zdt.year,
      targetMonth: zdt.month,
    };
  }, [selectedDate]);

  const { shifts: rawShifts, query } = useShiftRange({
    start: rangeStart,
    end: rangeEnd,
    enabled: true,
  });

  const filteredShifts = useMemo(() => {
    return [...rawShifts].sort((a, b) =>
      Temporal.Instant.compare(a.startAt, b.startAt),
    );
  }, [rawShifts, statusFilter]);

  const monthShifts = useMemo(() => {
    const tz = Temporal.Now.timeZoneId();
    return filteredShifts.filter((shift) => {
      const pd = shift.startAt.toZonedDateTimeISO(tz).toPlainDate();
      return pd.year === targetYear && pd.month === targetMonth;
    });
  }, [filteredShifts, targetYear, targetMonth]);

  const dayGroups = useMemo(() => groupByDay(monthShifts), [monthShifts]);
  const today = Temporal.Now.plainDateISO();

  return (
    <div className="w-full px-10">
      <div className={cn("mx-auto max-w-3xl py-4", className)}>
        <div className="space-y-4 pb-18">
          {query.isLoading && (
            <SkeletonListGroup
              containerClassName="space-y-3"
              titleContainerClassName="pt-3 pb-2"
              titleClassName="h-6 w-31"
              itemContainerClassName="flex flex-col gap-3 px-5"
              itemRenderer={() => <ShiftItemSkeleton />}
            />
          )}

          {!query.isLoading && dayGroups.length === 0 && (
            <ListStateWrapper>No shifts found.</ListStateWrapper>
          )}

          {dayGroups.map((group) => {
            const groupIsToday = group.date.equals(today);
            return (
              <section key={group.date.toString()} className="space-y-3">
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

          {!query.isLoading && dayGroups.length > 0 && (
            <ListStateWrapper>No more results</ListStateWrapper>
          )}
        </div>
      </div>
    </div>
  );
}

export default ScheduleListView;
