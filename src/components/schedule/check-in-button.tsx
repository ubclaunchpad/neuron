"use client";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { shiftTiming } from "./detail-status";
import { ShiftStatus, type ListShiftWithPersonalStatus } from "@/models/shift";
import { clientApi } from "@/trpc/client";

import { Clock4Icon } from "lucide-react";
import { type ComponentProps } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

const attendanceBadges = {
  present: { color: "success", label: "Checked in" },
  late: { color: "warning", label: "Checked in late" },
  excused: { color: "info", label: "Checked in (excused)" },
  absent: { color: "error", label: "Absent" },
} as const;

function countdown(ms: number) {
  const total = Math.floor(ms / 60000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return (
    [hours && `${hours}h`, minutes && `${minutes}m`]
      .filter(Boolean)
      .join(" ") || "0m"
  );
}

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

  if (shift.status === ShiftStatus.cancelled) return null;

  if (shift.assigned === false) return null;

  const { elapsed, closed, finished, untilOpen } = shiftTiming(
    shift.startAt,
    shift.endAt,
    now,
  );
  const status =
    shift.attendance?.status ?? (closed || finished ? "absent" : null);
  if (status) {
    const { color, label } = attendanceBadges[status];
    return (
      <Badge
        variant="colored-outline"
        color={color}
        className={cn("z-10", className)}
      >
        {label}
      </Badge>
    );
  }

  if (-elapsed > TWELVE_HOURS_MS) return null;
  if (untilOpen > 0) {
    return (
      <Badge className={className}>
        <Clock4Icon aria-hidden />
        <span>Check in: {countdown(untilOpen)}</span>
      </Badge>
    );
  }

  return (
    <CheckInAction
      shiftId={shift.id}
      size={size}
      variant={variant}
      className={className}
    />
  );
}

export function CheckInAction({
  shiftId,
  size,
  variant,
  className,
}: Pick<ComponentProps<typeof Button>, "size" | "variant" | "className"> & {
  shiftId: string;
}) {
  const refresh = useRefreshShiftDetails();
  const { mutate: checkIn, isPending } = clientApi.shift.checkIn.useMutation({
    onError: (error) => {
      if (
        ["BAD_REQUEST", "NOT_FOUND", "CONFLICT", "FORBIDDEN"].includes(
          error.data?.code ?? "",
        )
      )
        void refresh();
    },
    onSuccess: () => {
      toast.success("Checked in");
      void refresh();
    },
  });

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      pending={isPending}
      onClick={() => checkIn({ shiftId })}
    >
      <Clock4Icon aria-hidden />
      {size === "sm" ? "Check in" : "Check In"}
    </Button>
  );
}
