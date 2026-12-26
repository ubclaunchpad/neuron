"use client";

import { groupByDay } from "@/lib/group-by-day";
import { Temporal } from "@/lib/temporal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";
import { useCurrentMonthShifts } from "./use-current-month-shifts";

export function DashboardUpcomingShifts() {
  const router = useRouter();
  const now = useCurrentTime();
  const { shifts, query } = useCurrentMonthShifts(now);

  const upcomingShifts = useMemo(
    () =>
      shifts
        .filter(
          (s) => !s.canceled && Temporal.Instant.compare(s.endAt, now) >= 0,
        )
        .slice(0, 7),
    [shifts, now],
  );

  const dayGroups = useMemo(
    () => groupByDay(upcomingShifts, (shift) => shift.startAt),
    [upcomingShifts],
  );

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
          <DayGroupedList
            density="compact"
            groups={dayGroups}
            renderItem={(shift) => (
              <ShiftItem key={shift.id} shift={shift} onOpen={handleOpen} />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
