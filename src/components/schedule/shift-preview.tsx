"use client";

import { Badge } from "@/components/ui/badge";
import { useCurrentTime } from "@/hooks/use-current-time";
import { formatDayHeading } from "@/lib/date-format";
import { getEntityAccentColor } from "@/lib/entity-accent";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { shiftTiming } from "@/models/check-in";
import type { ListShift } from "@/models/shift";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { Clock, Users } from "lucide-react";
import { shiftBadge, shiftStaffingSummary } from "./detail-status";

/** A brief look at a shift: what, when, its status and who is on it. */
export function ShiftPreview({ shift }: { shift: ListShift }) {
  const { user } = useAuth();
  const timeZone = useDisplayTimeZone();
  const now = useCurrentTime();
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const status = shiftBadge(shift.canceled, timing);
  const staffing = shiftStaffingSummary(shift, user?.id, timing);
  const description = shift.classDescription?.trim();
  const start = shift.startAt.toZonedDateTimeISO(timeZone);
  const end = shift.endAt.toZonedDateTimeISO(timeZone);
  const time = formatTimeRange(
    start.toPlainTime().toString(),
    end.toPlainTime().toString(),
  );

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-1.5 gap-y-0.5">
      <span
        aria-hidden
        className="row-span-2 w-1.5 rounded"
        style={{ backgroundColor: getEntityAccentColor(shift.className) }}
      />
      <div className="flex items-start gap-1.5">
        <p className="min-w-0 flex-1 text-sm leading-tight font-medium wrap-break-word">
          {shift.className}
        </p>
        <Badge variant="compact-sm" color={status.color}>
          {status.label}
        </Badge>
      </div>
      <p className="flex items-center gap-1 text-muted-foreground">
        <Clock aria-hidden className="size-3 shrink-0" />
        {formatDayHeading(start.toPlainDate(), { showMonth: true })} · {time}
      </p>
      {staffing && (
        <p className="col-start-2 flex items-center gap-1 text-muted-foreground">
          <Users aria-hidden className="size-3 shrink-0" />
          {staffing}
        </p>
      )}
      {description && (
        <p className="col-start-2 mt-0.5 line-clamp-2 wrap-break-word text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}
