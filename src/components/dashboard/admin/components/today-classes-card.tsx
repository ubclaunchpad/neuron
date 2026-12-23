"use client";

import { DashboardCard } from "@/components/dashboard/dashboard-layout";
import {
  formatRosterAttendanceSummary,
  summarizeRosterAttendance,
} from "@/components/schedule/detail-status";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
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
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift, ListShiftWithRosterStatus } from "@/models/shift";

function isRosterShift(shift: ListShift): shift is ListShiftWithRosterStatus {
  return "attendance" in shift && Array.isArray(shift.attendance);
}

const dateOptions = { timeZone: NEURON_TIMEZONE };

function shiftStatusBadge(
  canceled: boolean,
  state: ReturnType<typeof shiftTiming>,
  hasOpenCoverage: boolean,
) {
  if (canceled) return { label: "Cancelled", color: "error" } as const;
  if (state.finished) return { label: "Complete", color: "success" } as const;
  if (state.started) return { label: "In progress", color: "warning" } as const;
  if (hasOpenCoverage)
    return { label: "Open coverage", color: "info" } as const;
  return null;
}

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
    <DashboardCard title="Today’s Classes" href="/schedule">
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
            const hasOpenCoverage =
              rosterShift?.coverageRequests.some(
                (request) =>
                  request.status === "open" && !request.requesterCheckedIn,
              ) ?? false;
            const badge = shiftStatusBadge(
              shift.canceled,
              state,
              hasOpenCoverage,
            );
            const description = shift.canceled
              ? undefined
              : summary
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
