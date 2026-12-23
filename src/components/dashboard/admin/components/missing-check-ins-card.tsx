"use client";

import { ChevronRight } from "lucide-react";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatElapsed, formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import {
  resolveLiveAlertStatus,
  type AttendanceAlert,
} from "@/models/attendance";
import { shiftTiming } from "@/models/check-in";

const dateOptions = { timeZone: NEURON_TIMEZONE };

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
    <Card className="flex max-h-full min-h-0 flex-col">
      <CardHeader className="shrink-0">
        <CardTitle>Missing Check-ins</CardTitle>
        {!isLoading && !isError && items.length > 0 && (
          <CardAction>
            <Badge variant="compact" color="warning">
              {items.length}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-col">
        <ScrollArea scrollShadow className="min-h-0">
          {isLoading ? (
            <SkeletonListGroup itemRenderer={() => <ShiftItemSkeleton />} />
          ) : isError ? (
            <ListErrorState onRetry={onRetry} />
          ) : items.length === 0 ? (
            <ListEmptyState title="No missing check-ins">
              No overdue, missed, or late check-ins today
            </ListEmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {items.map((alert) => {
                const { shiftId, className, startAt, endAt, volunteer } = alert;
                const alertKey = `${shiftId}-${volunteer.id}`;
                const fullName = `${volunteer.name} ${volunteer.lastName}`;
                const timing = shiftTiming(startAt, endAt, now);
                const status = resolveLiveAlertStatus(alert.status, timing);
                const secondaryTime =
                  status === "late"
                    ? alert.checkedInAt
                      ? `${formatElapsed(startAt, alert.checkedInAt)} late`
                      : "Late"
                    : status === "missed-shift"
                      ? `Ended ${formatElapsed(endAt, now)} ago`
                      : `${formatElapsed(startAt, now)} ago`;

                return (
                  <ScheduleItemRow
                    key={alertKey}
                    selected={selectedAlertKey === alertKey}
                    onOpen={() => onSelectAlert(shiftId, alertKey)}
                    openLabel={`Review ${fullName} for ${className}`}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed={className} />
                      <ScheduleItemRowTime
                        primary={formatTime(startAt, dateOptions)}
                        secondary={secondaryTime}
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>{fullName}</ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          {className}
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      {status === "late" ? (
                        <Badge variant="compact" color="warning">
                          Checked in late
                        </Badge>
                      ) : status === "missed-shift" ? (
                        <Badge variant="compact" color="error">
                          Missed shift
                        </Badge>
                      ) : status === "missed-check-in" ? (
                        <Badge variant="compact" color="error">
                          Missed check-in
                        </Badge>
                      ) : (
                        <Badge variant="compact" color="warning">
                          Overdue
                        </Badge>
                      )}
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
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
