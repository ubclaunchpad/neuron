"use client";

import { formatDateTime, formatTimeRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckInAction } from "@/components/schedule/check-in-button";
import {
  attendanceMessage,
  shiftTiming,
} from "@/components/schedule/detail-status";
import { WithPermission } from "@/components/utils/with-permission";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/list-state";
import Link from "next/link";
import { isDashboardCheckInShift } from "./check-in-status";
import { CHECK_IN } from "@/models/check-in";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { Clock } from "lucide-react";
import { useMemo } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";

function useCountdownToInstant(target: Temporal.Instant) {
  const now = useCurrentTime();
  const totalSeconds = Math.max(
    0,
    Math.floor(now.until(target).total({ unit: "seconds" })),
  );
  const days = Math.floor(totalSeconds / (60 * 60 * 24));
  const hours = Math.floor((totalSeconds % (60 * 60 * 24)) / (60 * 60));
  const minutes = Math.floor((totalSeconds % (60 * 60)) / 60);
  return { days, hours, minutes, now };
}

function CountdownUnit({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <span className="font-display text-4xl sm:text-5xl font-light tabular-nums leading-none">
        {value}
      </span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </span>
  );
}

function CheckInActiveCard({ shift }: { shift: ListShiftWithPersonalStatus }) {
  const now = useCurrentTime(10000);
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const message = attendanceMessage(
    shift.startAt,
    timing,
    shift.attendance,
    shift.coverageRequest?.status === "open",
  );
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Shift check-in</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex min-w-0 flex-col gap-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              variant="compact"
              color={
                message?.tone === "success"
                  ? "success"
                  : message?.tone === "warning"
                    ? "warning"
                    : "info"
              }
            >
              {shift.attendance
                ? "Checked in"
                : timing.canCheckIn
                  ? "Check-in open"
                  : "Check-in closed"}
            </Badge>
            <Button
              variant="link-primary"
              render={<Link href={`/schedule?shiftId=${shift.id}&view=list`} />}
            >
              View shift
            </Button>
          </div>
          <p className="font-medium [overflow-wrap:anywhere]">
            {shift.className}
          </p>
          <p className="text-muted-foreground">
            {formatTimeRange(shift.startAt, shift.endAt)}
          </p>
          {message && (
            <div role="status" className="border-l-2 border-primary pl-3">
              <p className="font-medium">{message.heading}</p>
              <p className="text-muted-foreground">{message.detail}</p>
            </div>
          )}
          {!shift.attendance && timing.canCheckIn && (
            <div className="flex justify-end">
              <WithPermission
                permissions={{ permission: { shifts: ["check-in"] } }}
              >
                <CheckInAction shiftId={shift.id} />
              </WithPermission>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function CountdownCard({ shift }: { shift: ListShiftWithPersonalStatus }) {
  const checkInOpensAt = shift.startAt.subtract({ minutes: CHECK_IN.early });
  const { days, hours, minutes, now } = useCountdownToInstant(checkInOpensAt);

  // Switch to check-in card once window opens
  if (Temporal.Instant.compare(now, checkInOpensAt) >= 0) {
    return <CheckInActiveCard shift={shift} />;
  }

  return (
    <div className="min-h-40 rounded-xl border bg-card flex flex-col justify-center items-center gap-3 p-4 text-center">
      <p className="text-sm font-medium text-muted-foreground">Next check-in</p>
      <div className="flex items-baseline gap-4 flex-wrap">
        <CountdownUnit value={days} label="days" />
        <CountdownUnit value={hours} label="hours" />
        <CountdownUnit value={minutes} label="minutes" />
      </div>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {shift.className} • {formatDateTime(shift.startAt)}
      </p>
    </div>
  );
}

export function DashboardCheckInWidget() {
  const now = useCurrentTime();
  const { rangeStart, rangeEnd } = useMemo(() => {
    const tz = Temporal.Now.timeZoneId();
    const zdt = now.toZonedDateTimeISO(tz);
    const startOfMonth = zdt.with({ day: 1 }).startOfDay();
    const endOfMonth = startOfMonth
      .add({ months: 1 })
      .subtract({ milliseconds: 1 });
    return {
      rangeStart: startOfMonth.toInstant(),
      rangeEnd: endOfMonth.toInstant(),
    };
  }, [now]);

  const { shifts, query } = useShiftRange({
    start: rangeStart,
    end: rangeEnd,
    enabled: true,
  });

  // Find the earliest upcoming shift within 12 hours or currently active
  const relevantShift = useMemo(() => {
    return (shifts as ListShiftWithPersonalStatus[]).find((s) =>
      isDashboardCheckInShift(s, now),
    );
  }, [shifts, now]);

  if (query.isLoading) {
    return <Skeleton className="h-full min-h-40 w-full rounded-xl" />;
  }

  if (query.isError) {
    return <ListErrorState onRetry={() => void query.refetch()} />;
  }

  if (!relevantShift) {
    return (
      <div className="h-full min-h-40 border bg-card rounded-xl flex flex-col items-center justify-center gap-2 p-6 text-center">
        <Clock className="size-7 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">
          No upcoming shifts today
        </p>
      </div>
    );
  }

  return <CountdownCard shift={relevantShift} />;
}
