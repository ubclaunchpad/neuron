"use client";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";

import { Button } from "@/components/ui/button";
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

import { Clock4Icon } from "lucide-react";
import { useMemo, type ComponentProps } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

export function CheckInButton({
  shift,
  size,
  variant = "outline-primary",
  className,
}: {
  shift: ListShiftWithPersonalStatus;
  size?: ComponentProps<typeof Button>["size"];
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const now = useCurrentTime(10000);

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

  const attendance = shift.attendance;

  const refresh = useRefreshShiftDetails();
  const { mutate: checkIn, isPending } = clientApi.shift.checkIn.useMutation({
    onSuccess: () => {
      toast.success("Checked in");
      void refresh();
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
            variant="colored-outline"
            color="success"
            className={cn("z-10", className)}
          >
            Checked in
          </Badge>
        );
      case AttendanceStatus.late:
        return (
          <Badge
            variant="colored-outline"
            color="warning"
            className={cn("z-10", className)}
          >
            Checked in late
          </Badge>
        );
      case AttendanceStatus.excused:
        return (
          <Badge
            variant="colored-outline"
            color="info"
            className={cn("z-10", className)}
          >
            Checked in (excused)
          </Badge>
        );
      case AttendanceStatus.absent:
        return (
          <Badge
            variant="colored-outline"
            color="error"
            className={cn("z-10", className)}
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
      <Badge
        variant="colored-outline"
        color="error"
        className={cn("z-10", className)}
      >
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
        variant={variant}
        size={size}
        className={className}
        pending={isPending}
        onClick={() => checkIn({ shiftId: shift.id })}
      >
        <Clock4Icon aria-hidden />
        {size === "sm" ? "Check in" : "Check In"}
      </Button>
    );
  }

  return null;
}
