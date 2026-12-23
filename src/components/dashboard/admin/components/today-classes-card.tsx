"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  formatRosterAttendanceSummary,
  summarizeRosterAttendance,
} from "@/components/schedule/detail-status";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DayGroupedList,
  type DayGroup,
} from "@/components/ui/day-grouped-list";
import { ListErrorState } from "@/components/ui/list-state";
import {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
} from "@/components/ui/schedule-item-row";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift } from "@/models/shift";
import { isRosterShift } from "../utils";

const dateOptions = { timeZone: NEURON_TIMEZONE };

export function TodayClassesCard({
  shifts,
  today,
  now,
  isLoading,
  isError,
  onRetry,
  selectedShiftId,
  onSelectShift,
}: {
  shifts: ListShift[];
  today: Temporal.PlainDate;
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedShiftId: string | null;
  onSelectShift: (shiftId: string) => void;
}) {
  const groups: DayGroup<ListShift>[] = shifts.length
    ? [{ date: today, items: shifts }]
    : [];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="shrink-0">
        <Link
          href="/schedule"
          className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle>Today’s Classes</CardTitle>
          <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
        </Link>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        <ScrollArea scrollShadow className="min-h-0 flex-1">
          {isError ? (
            <ListErrorState onRetry={onRetry} />
          ) : (
            <DayGroupedList
              density="compact"
              today={today}
              groups={groups}
              isLoading={isLoading}
              renderSkeleton={() => <ShiftItemSkeleton />}
              emptyMessage="No classes scheduled today"
              renderItem={(shift) => {
                const state = shiftTiming(shift.startAt, shift.endAt, now);
                const rosterShift = isRosterShift(shift) ? shift : null;
                const summary = rosterShift
                  ? summarizeRosterAttendance(
                      rosterShift.attendance.map((entry) => ({
                        id: entry.volunteer.id,
                        status: entry.volunteer.status,
                        attendance: entry.attendance,
                      })),
                    )
                  : null;
                const openCoverageCount =
                  rosterShift?.coverageRequests.filter(
                    (request) =>
                      request.status === "open" && !request.requesterCheckedIn,
                  ).length ?? 0;

                const description = summary
                  ? state.started
                    ? formatRosterAttendanceSummary(summary)
                    : `${summary.activeCount} ${summary.activeCount === 1 ? "volunteer" : "volunteers"} assigned`
                  : (shift.classDescription ?? undefined);

                return (
                  <ScheduleItemRow
                    key={shift.id}
                    selected={selectedShiftId === shift.id}
                    onOpen={() => onSelectShift(shift.id)}
                    openLabel={`Open ${shift.className} at ${formatTime(shift.startAt, dateOptions)}`}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed={shift.className} />
                      <ScheduleItemRowTime
                        startAt={shift.startAt}
                        endAt={shift.endAt}
                        timeZone={NEURON_TIMEZONE}
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>
                          {shift.className}
                        </ScheduleItemRowTitle>
                        {description && (
                          <ScheduleItemRowDescription>
                            {description}
                          </ScheduleItemRowDescription>
                        )}
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      {shift.canceled ? (
                        <Badge variant="compact" color="error">
                          Cancelled
                        </Badge>
                      ) : state.finished ? (
                        <Badge variant="compact" color="success">
                          Complete
                        </Badge>
                      ) : state.started ? (
                        <Badge variant="compact" color="warning">
                          In progress
                        </Badge>
                      ) : openCoverageCount > 0 ? (
                        <Badge variant="compact" color="info">
                          Open coverage
                        </Badge>
                      ) : null}
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>
                );
              }}
            />
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
