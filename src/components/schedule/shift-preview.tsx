"use client";

import { Badge } from "@/components/ui/badge";
import { useCurrentTime } from "@/hooks/use-current-time";
import { formatDayHeading, formatTimeRange } from "@/lib/date-format";
import { getEntityAccentColor } from "@/lib/entity-accent";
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
  const day = shift.startAt.toZonedDateTimeISO(timeZone).toPlainDate();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <span
          aria-hidden
          className="mt-1 h-3.5 w-1 shrink-0 rounded-full"
          style={{ backgroundColor: getEntityAccentColor(shift.className) }}
        />
        <p className="min-w-0 flex-1 leading-snug font-medium">
          {shift.className}
        </p>
        <Badge variant="compact" color={status.color}>
          {status.label}
        </Badge>
      </div>
      <p className="flex items-center gap-2 text-muted-foreground">
        <Clock aria-hidden className="size-3.5 shrink-0" />
        {formatDayHeading(day, { showMonth: true })} ·{" "}
        {formatTimeRange(shift.startAt, shift.endAt, { timeZone })}
      </p>
      {staffing && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Users aria-hidden className="size-3.5 shrink-0" />
          {staffing}
        </p>
      )}
      {description && (
        <p className="line-clamp-2 text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
