"use client";

import { Badge } from "@/components/ui/badge";
import { useCurrentTime } from "@/hooks/use-current-time";
import { formatDayHeading, formatTimeRange } from "@/lib/date-format";
import { getEntityAccentColor } from "@/lib/entity-accent";
import { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift } from "@/models/shift";
import { useAuth } from "@/providers/client-auth-provider";
import { Clock, Users } from "lucide-react";
import { shiftBadge, shiftStaffingSummary } from "./detail-status";

/** A brief look at a shift: what, when, its status and who is on it. */
export function ShiftPreview({ shift }: { shift: ListShift }) {
  const { user } = useAuth();
  const now = useCurrentTime();
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const status = shiftBadge(shift.canceled, timing);
  const staffing = shiftStaffingSummary(shift, user?.id, timing);
  const day = shift.startAt
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainDate();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <span
          aria-hidden
          className="mt-1 h-3.5 w-1 shrink-0 rounded-full bg-(--accent-color)"
          style={
            {
              "--accent-color": getEntityAccentColor(shift.className),
            } as React.CSSProperties
          }
        />
        <p className="min-w-0 flex-1 leading-snug font-medium">
          {shift.className}
        </p>
        <Badge variant="compact" color={status.color}>
          {status.label}
        </Badge>
      </div>
      <dl className="flex flex-col gap-1 text-muted-foreground">
        <div className="flex items-center gap-2">
          <dt className="sr-only">When</dt>
          <Clock aria-hidden className="size-3.5 shrink-0" />
          <dd>
            {formatDayHeading(day, { showMonth: true })} ·{" "}
            {formatTimeRange(shift.startAt, shift.endAt)}
          </dd>
        </div>
        {staffing && (
          <div className="flex items-center gap-2">
            <dt className="sr-only">Volunteers</dt>
            <Users aria-hidden className="size-3.5 shrink-0" />
            <dd>{staffing}</dd>
          </div>
        )}
      </dl>
      {shift.classDescription && (
        <p className="line-clamp-2 text-muted-foreground">
          {shift.classDescription}
        </p>
      )}
    </div>
  );
}
