"use client";

import { ChevronRight } from "lucide-react";
import { DashboardCard } from "@/components/dashboard/dashboard-layout";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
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
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatElapsed, formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import {
  resolveLiveAlertStatus,
  type AttendanceAlert,
  type AttendanceAlertStatus,
} from "@/models/attendance";
import { fullName } from "@/lib/full-name";
import { shiftTiming } from "@/models/check-in";

const dateOptions = { timeZone: NEURON_TIMEZONE };

const alertBadges: Record<
  AttendanceAlertStatus,
  { label: string; color: "warning" | "error" }
> = {
  late: { label: "Checked in late", color: "warning" },
  "missed-shift": { label: "Missed shift", color: "error" },
  "missed-check-in": { label: "Missed check-in", color: "error" },
  overdue: { label: "Overdue", color: "warning" },
};

export function MissingCheckInsCard({
  items,
  now,
  isLoading,
  isError,
  onRetry,
  selectedAlertKey,
  onSelectAlert,
}: {
  items: AttendanceAlert[];
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedAlertKey: string | null;
  onSelectAlert: (shiftId: string, alertKey: string) => void;
}) {
  return (
    <DashboardCard
      title="Attendance Alerts"
      capped
      badgeCount={!isLoading && !isError ? items.length : undefined}
      badgeColor="warning"
    >
      {isLoading ? (
        <SkeletonListGroup itemRenderer={() => <ShiftItemSkeleton />} />
      ) : isError ? (
        <ListErrorState onRetry={onRetry} />
      ) : items.length === 0 ? (
        <ListEmptyState title="No attendance alerts">
          No overdue, missed, or late check-ins today
        </ListEmptyState>
      ) : (
        <div className="flex flex-col gap-0.5">
          {items.map((alert) => {
            const { shiftId, className, startAt, endAt, volunteer } = alert;
            const alertKey = `${shiftId}-${volunteer.id}`;
            const volunteerName = fullName(volunteer);
            const status = resolveLiveAlertStatus(
              alert.status,
              shiftTiming(startAt, endAt, now),
            );
            const badge = alertBadges[status];
            const secondaryTime =
              status === "late"
                ? alert.checkedInAt
                  ? `${formatElapsed(startAt, alert.checkedInAt)} late`
                  : "Late"
                : status === "missed-shift"
                  ? `Ended ${formatElapsed(endAt, now)} ago`
                  : `Started ${formatElapsed(startAt, now)} ago`;

            return (
              <ScheduleItemRow
                key={alertKey}
                selected={selectedAlertKey === alertKey}
                onOpen={() => onSelectAlert(shiftId, alertKey)}
                openLabel={`Review ${volunteerName} for ${className}`}
              >
                <ScheduleItemRowBody>
                  <ScheduleItemRowAccent seed={className} />
                  <ScheduleItemRowTime
                    primary={formatTime(startAt, dateOptions)}
                    secondary={secondaryTime}
                  />
                  <ScheduleItemRowContent>
                    <ScheduleItemRowTitle>{volunteerName}</ScheduleItemRowTitle>
                    <ScheduleItemRowDescription>
                      {className}
                    </ScheduleItemRowDescription>
                  </ScheduleItemRowContent>
                </ScheduleItemRowBody>
                <ScheduleItemRowActions>
                  <Badge variant="compact" color={badge.color}>
                    {badge.label}
                  </Badge>
                  <ChevronRight
                    aria-hidden
                    className="size-4 text-muted-foreground"
                  />
                </ScheduleItemRowActions>
              </ScheduleItemRow>
            );
          })}
        </div>
      )}
    </DashboardCard>
  );
}
