"use client";

import { DashboardCard } from "@/components/dashboard/dashboard-layout";
import {
  formatRosterAttendanceSummary,
  summarizeRosterAttendance,
} from "@/components/schedule/detail-status";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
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
import { formatTime } from "@/lib/date-format";
import { groupByDay } from "@/lib/group-by-day";
import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift, ListShiftWithRosterStatus } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";

function isRosterShift(shift: ListShift): shift is ListShiftWithRosterStatus {
  return "attendance" in shift && Array.isArray(shift.attendance);
}

function shiftStatusBadge(
  state: ReturnType<typeof shiftTiming>,
  hasOpenCoverage: boolean,
) {
  if (state.finished) return { label: "Complete", color: "success" } as const;
  if (state.started) return { label: "In progress", color: "warning" } as const;
  if (hasOpenCoverage)
    return { label: "Open coverage", color: "info" } as const;
  return null;
}

export function TodayClassesCard({
  shifts,
  today,
  programDay,
  now,
  isLoading,
  isError,
  onRetry,
  selectedShiftId,
  onSelectShift,
}: {
  shifts: ListShift[];
  today: Temporal.PlainDate;
  /** The day the classes are from, if it isn't the reader's own. */
  programDay: string | null;
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedShiftId: string | null;
  onSelectShift: (shiftId: string) => void;
}) {
  const timeZone = useDisplayTimeZone();
  const groups = groupByDay(shifts, (shift) => shift.startAt, timeZone);

  return (
    <DashboardCard
      title={programDay ? `Classes on ${programDay}` : "Today’s Classes"}
      href="/schedule"
    >
      {isError ? (
        <ListErrorState onRetry={onRetry} />
      ) : (
        <DayGroupedList
          density="compact"
          today={today}
          groups={groups}
          isLoading={isLoading}
          renderSkeleton={() => <ShiftItemSkeleton />}
          emptyMessage={
            programDay ? "No classes scheduled" : "No classes scheduled today"
          }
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
            const hasOpenCoverage =
              rosterShift?.coverageRequests.some(
                (request) =>
                  request.status === "open" && !request.requesterCheckedIn,
              ) ?? false;
            const badge = shiftStatusBadge(state, hasOpenCoverage);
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
                openLabel={`Open ${shift.className} at ${formatTime(shift.startAt, { timeZone })}`}
              >
                <ScheduleItemRowBody>
                  <ScheduleItemRowAccent seed={shift.className} />
                  <ScheduleItemRowTime
                    startAt={shift.startAt}
                    endAt={shift.endAt}
                    timeZone={timeZone}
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
                  {badge && (
                    <Badge variant="compact" color={badge.color}>
                      {badge.label}
                    </Badge>
                  )}
                </ScheduleItemRowActions>
              </ScheduleItemRow>
            );
          }}
        />
      )}
    </DashboardCard>
  );
}
