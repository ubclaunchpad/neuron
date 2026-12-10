"use client";

import { Button } from "@/components/primitives/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AttendanceStatus } from "@/models/interfaces";
import {
  ShiftStatus,
  type ListShiftWithPersonalStatus,
  type ShiftAttendanceSummary,
} from "@/models/shift";
import { Temporal } from "@/lib/temporal";
import { clientApi } from "@/trpc/client";
import { cva } from "class-variance-authority";
import { Clock4Icon } from "lucide-react";
import { useMemo, type ComponentProps } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

const statusBadgeStyles = cva("z-10", {
  variants: {
    status: {
      present: "border-emerald-200 bg-emerald-50 text-emerald-700",
      late: "border-amber-200 bg-amber-50 text-amber-800",
      excused: "border-blue-200 bg-blue-50 text-blue-700",
      absent: "border-destructive bg-destructive/10 text-destructive",
    },
  },
});

export function CheckInButton({
  shift,
  size,
  className,
}: {
  shift: ListShiftWithPersonalStatus;
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const now = useCurrentTime();

  const checkInOpensAt = useMemo(
    () => shift.startAt.subtract({ minutes: 15 }),
    [shift.startAt],
  );
  const checkInClosesAt = useMemo(
    () => shift.startAt.add({ minutes: 30 }),
    [shift.startAt],
  );
  const timeUntilCheckIn = useMemo(() => {
    if (Temporal.Instant.compare(now, checkInOpensAt) >= 0) return "0m";

    const totalMinutes = Math.floor(
      now.until(checkInOpensAt).total({ unit: "minutes" }),
    );
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const parts: string[] = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    return parts.length > 0 ? parts.join(" ") : "0m";
  }, [checkInOpensAt, now]);

  const attendance = shift.attendance as ShiftAttendanceSummary | undefined;

  const apiUtils = clientApi.useUtils();
  const { mutate: checkIn, isPending } = clientApi.shift.checkIn.useMutation({
    onSuccess: (_, variables) => {
      void apiUtils.shift.list.invalidate();
      void apiUtils.shift.byId.invalidate({ shiftId: variables.shiftId });
    },
  });

  if (shift.status === ShiftStatus.cancelled) return null;

  const msUntilStart = shift.startAt.epochMilliseconds - now.epochMilliseconds;
  const isBeforeWindow = Temporal.Instant.compare(now, checkInOpensAt) < 0;
  const isWithinWindow =
    Temporal.Instant.compare(now, checkInOpensAt) >= 0 &&
    Temporal.Instant.compare(now, checkInClosesAt) <= 0;
  const isAfterWindow = Temporal.Instant.compare(now, checkInClosesAt) > 0;

  if (attendance) {
    switch (attendance.status) {
      case AttendanceStatus.present:
        return (
          <Badge
            className={cn(statusBadgeStyles({ status: "present" }), className)}
          >
            Checked in
          </Badge>
        );
      case AttendanceStatus.late:
        return (
          <Badge
            className={cn(statusBadgeStyles({ status: "late" }), className)}
          >
            Checked in late
          </Badge>
        );
      case AttendanceStatus.excused:
        return (
          <Badge
            className={cn(statusBadgeStyles({ status: "excused" }), className)}
          >
            Checked in (excused)
          </Badge>
        );
      case AttendanceStatus.absent:
        return (
          <Badge
            className={cn(statusBadgeStyles({ status: "absent" }), className)}
          >
            Absent
          </Badge>
        );
      default:
        break;
    }
  }

  if (msUntilStart > TWELVE_HOURS_MS) {
    return null;
  }

  if (isAfterWindow) {
    return (
      <Badge className={cn(statusBadgeStyles({ status: "absent" }), className)}>
        Absent
      </Badge>
    );
  }

  if (isBeforeWindow) {
    return (
      <Badge className={className}>
        <Clock4Icon aria-hidden />
        <span>Check in: {timeUntilCheckIn}</span>
      </Badge>
    );
  }

  if (isWithinWindow) {
    return (
      <Button
        variant="outline"
        className={cn("border-primary", className)}
        pending={isPending}
        startIcon={<Clock4Icon aria-hidden />}
        onClick={() => checkIn({ shiftId: shift.id })}
      >
        Check In
      </Button>
    );
  }

  return null;
}
