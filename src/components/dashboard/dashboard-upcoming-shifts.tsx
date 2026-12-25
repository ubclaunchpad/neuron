"use client";

import { formatMonthDay } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import type { ListShift } from "@/models/shift";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";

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
  return Array.from(groups.values());
}

export function DashboardUpcomingShifts() {
  const router = useRouter();
  const now = useCurrentTime();
  const { rangeStart, rangeEnd } = useMemo(() => {
    const tz = Temporal.Now.timeZoneId();
    const zdt = now.toZonedDateTimeISO(tz);
    const startOfMonth = zdt.with({ day: 1 }).startOfDay();
    const endOfMonth = startOfMonth
      .add({ months: 1 })
      .subtract({ milliseconds: 1 });
    return {
      rangeStart: startOfMonth.toInstant(),
      rangeEnd: endOfMonth.toInstant(),
    };
  }, [now]);

  const { shifts, query } = useShiftRange({
    start: rangeStart,
    end: rangeEnd,
    enabled: true,
  });

  const upcomingShifts = useMemo(
    () =>
      shifts
        .filter(
          (s) => !s.canceled && Temporal.Instant.compare(s.endAt, now) >= 0,
        )
        .slice(0, 7),
    [shifts, now],
  );

  const dayGroups = useMemo(() => groupByDay(upcomingShifts), [upcomingShifts]);
  const today = Temporal.Now.plainDateISO();

  const handleOpen = (shiftId: string) => {
    router.push(`/schedule?shiftId=${shiftId}&view=list`);
  };

  return (
    <Card className="flex flex-col h-full">
      <CardHeader>
        <Link href="/schedule" className="flex items-center gap-1">
          <CardTitle>My Upcoming Shifts</CardTitle>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 overflow-y-auto">
        {query.isLoading ? (
          <SkeletonListGroup itemRenderer={() => <ShiftItemSkeleton />} />
        ) : query.isError ? (
          <ListErrorState onRetry={() => void query.refetch()} />
        ) : dayGroups.length === 0 ? (
          <ListEmptyState title="No upcoming shifts">
            Your assigned shifts will appear here.
          </ListEmptyState>
        ) : (
          <div className="space-y-3">
            {dayGroups.map((group) => (
              <div key={group.date.toString()}>
                <div className="flex items-center gap-2 mb-1 px-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    {formatMonthDay(group.date)}
                  </span>
                  {group.date.equals(today) && (
                    <span className="text-xs font-semibold text-primary">
                      Today
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  {group.shifts.map((shift) => (
                    <ShiftItem
                      key={shift.id}
                      shift={shift}
                      onOpen={handleOpen}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
