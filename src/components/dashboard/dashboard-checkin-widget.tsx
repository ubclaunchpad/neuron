"use client";

import { formatDateTime, formatTimeRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { Skeleton } from "@/components/ui/skeleton";
import { useCheckInMutation } from "@/components/schedule/use-check-in-mutation";
import {
  attendanceMessage,
  shiftTiming,
} from "@/components/schedule/detail-status";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/list-state";
import Link from "next/link";
import { isDashboardCheckInShift } from "./check-in-status";
import { CHECK_IN } from "@/models/check-in";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { ArrowRight, Check, Clock, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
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
  const checkIn = useCheckInMutation();
  // Only a confirmed server response can move the tile to its success state.
  // Keep that response while the related queries refresh.
  const attendance = shift.attendance ?? checkIn.data;
  const checkedIn = !!attendance && attendance.status !== "absent";
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const message = attendanceMessage(
    shift.startAt,
    timing,
    attendance,
    shift.coverageRequest?.status === "open",
  );
  const unavailable = checkedIn || checkIn.isPending || !timing.canCheckIn;
  const title = checkedIn
    ? "Checked in"
    : checkIn.isPending
      ? "Checking in…"
      : !timing.canCheckIn
        ? "Check-in closed"
        : checkIn.isError
          ? "Try again"
          : "Check in";

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* This custom surface is the entire action. Keep the same focusable
          element after success rather than replacing the focused button. */}
      <button
        type="button"
        data-slot="dashboard-check-in"
        data-state={
          checkedIn ? "checked-in" : checkIn.isPending ? "pending" : "ready"
        }
        aria-disabled={unavailable}
        aria-busy={checkIn.isPending || undefined}
        aria-label={`${title} · ${shift.className}`}
        onClick={() => {
          if (!unavailable) checkIn.mutate({ shiftId: shift.id });
        }}
        className={cn(
          "group/check-in relative flex min-h-52 w-full min-w-0 flex-col justify-between gap-6 overflow-hidden rounded-xl border p-5 text-left shadow-sm outline-none transition-[background-color,border-color,color,box-shadow] duration-500 focus-visible:ring-3 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none sm:p-6",
          checkedIn
            ? "border-success/20 bg-success-surface text-success-foreground"
            : "border-primary bg-primary text-primary-foreground",
          !unavailable &&
            "cursor-pointer hover:bg-primary/95 hover:shadow-md active:shadow-none",
          checkIn.isPending && "cursor-wait",
        )}
      >
        <span className="relative flex w-full min-w-0 items-start justify-between gap-4">
          <span className="flex min-w-0 flex-col gap-3">
            <span className="text-xs font-medium opacity-80">
              {checkedIn ? "You’re all set" : "Your shift check-in"}
            </span>
            <span className="font-display text-2xl leading-tight font-semibold tracking-tight">
              {title}
            </span>
            <span className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="font-medium [overflow-wrap:anywhere]">
                {shift.className}
              </span>
              <span className="opacity-80">
                {formatTimeRange(shift.startAt, shift.endAt)}
              </span>
            </span>
          </span>
          <span
            aria-hidden
            className={cn(
              "mt-1 flex size-12 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color] duration-500 motion-reduce:transition-none",
              checkedIn
                ? "border-success/20 bg-success/10"
                : "border-primary-foreground/25 bg-primary-foreground/10",
              checkedIn &&
                checkIn.isSuccess &&
                "motion-safe:animate-check-in-confirm",
            )}
          >
            {checkedIn ? (
              <Check
                className={cn(
                  "size-6",
                  checkIn.isSuccess &&
                    "motion-safe:[&_path]:animate-check-in-draw",
                )}
              />
            ) : checkIn.isPending ? (
              <LoaderCircle className="size-6 motion-safe:animate-spin" />
            ) : (
              <ArrowRight className="size-6 transition-transform duration-200 group-hover/check-in:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" />
            )}
          </span>
        </span>
        <span
          className={cn(
            "flex w-full items-start gap-2 border-t pt-3 text-xs leading-5",
            checkedIn ? "border-success/15" : "border-primary-foreground/20",
          )}
        >
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 opacity-75" />
          <span>
            <span className="block font-medium">
              {checkIn.isError && !checkedIn && timing.canCheckIn
                ? "Couldn’t check in. Select to try again."
                : message?.heading}
            </span>
            {message?.detail && (
              <span className="block opacity-80">{message.detail}</span>
            )}
          </span>
        </span>
      </button>
      <span role="status" className="sr-only">
        {checkedIn ? message?.heading : checkIn.isPending ? "Checking in" : ""}
      </span>
      <div className="flex justify-end">
        <Button
          variant="link-primary"
          render={<Link href={`/schedule?shiftId=${shift.id}&view=list`} />}
        >
          View shift <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

function CountdownCard({ shift }: { shift: ListShiftWithPersonalStatus }) {
  const checkInOpensAt = shift.startAt.subtract({ minutes: CHECK_IN.early });
  const { days, hours, minutes, now } = useCountdownToInstant(checkInOpensAt);

  // Switch to check-in card once window opens
  if (Temporal.Instant.compare(now, checkInOpensAt) >= 0) {
    return (
      <WithPermission permissions={{ permission: { shifts: ["check-in"] } }}>
        <CheckInActiveCard key={shift.id} shift={shift} />
      </WithPermission>
    );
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
