"use client";

import { formatDateTime, formatTimeRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { Skeleton } from "@/components/ui/skeleton";
import { useCheckInMutation } from "@/components/schedule/use-check-in-mutation";
import { attendanceMessage } from "@/components/schedule/detail-status";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
import Link from "next/link";
import {
  CHECK_IN_LOOKAHEAD_HOURS,
  isDashboardCheckInShift,
} from "./check-in-status";
import { CHECK_IN, shiftTiming } from "@/models/check-in";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { Check, CheckCircle2Icon, LoaderCircle } from "lucide-react";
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
  const checkIn = useCheckInMutation({ showSuccessToast: false });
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
  const retry = checkIn.isError && !checkedIn && timing.canCheckIn;
  const unavailable = checkedIn || checkIn.isPending || !timing.canCheckIn;
  const title = checkedIn
    ? (message?.heading ?? "Checked in")
    : checkIn.isPending
      ? "Checking in…"
      : !timing.canCheckIn
        ? "Check-in closed"
        : retry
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
          "relative flex min-h-48 w-full min-w-0 flex-col items-start justify-center gap-3 overflow-hidden rounded-xl border p-5 text-left shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-6",
          checkedIn
            ? "border-success/20 bg-success-surface text-success-foreground"
            : "border-primary bg-primary text-primary-foreground",
          !unavailable &&
            "cursor-pointer transition-colors hover:bg-primary/90 motion-reduce:transition-none",
          checkIn.isPending && "cursor-wait",
        )}
      >
        <span
          className={cn(
            "flex gap-2 font-display text-xl leading-tight font-semibold tracking-tight",
            checkedIn ? "flex-col items-start text-lg" : "items-center",
          )}
        >
          {checkIn.isPending ? (
            <LoaderCircle
              aria-hidden
              className="size-5 motion-safe:animate-spin"
            />
          ) : (
            <CheckCircle2Icon
              aria-hidden
              className={checkedIn ? "size-7" : "size-5"}
            />
          )}
          {title}
        </span>
        <span className="flex max-w-full flex-col gap-1 text-sm">
          <span className="font-medium [overflow-wrap:anywhere]">
            {shift.className}
          </span>
          <span>{formatTimeRange(shift.startAt, shift.endAt)}</span>
        </span>
        {!checkedIn && (
          <span className="text-xs leading-5">
            <span className="block font-medium">
              {retry
                ? "Couldn’t check in. Select to try again."
                : message?.heading}
            </span>
            {message?.detail && <span className="block">{message.detail}</span>}
          </span>
        )}
        {checkedIn && checkIn.isSuccess && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 hidden place-items-center bg-primary text-primary-foreground motion-safe:grid motion-safe:animate-check-in-confirm"
          >
            <Check className="size-16 motion-safe:[&_path]:animate-check-in-draw" />
          </span>
        )}
      </button>
      <span role="status" className="sr-only">
        {checkedIn
          ? title
          : retry
            ? "Couldn’t check in. Try again."
            : checkIn.isPending
              ? "Checking in"
              : ""}
      </span>
      <div className="flex justify-end">
        <Button
          variant="link-primary"
          render={<Link href={`/schedule?shiftId=${shift.id}&view=list`} />}
        >
          View shift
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

  if (query.isError || !relevantShift) {
    return (
      <div className="flex h-full min-h-40 flex-col justify-center rounded-xl border bg-card p-4">
        {query.isError ? (
          <ListErrorState onRetry={() => void query.refetch()} />
        ) : (
          // This tile has no heading, so its empty state must name what it
          // tracks. It only looks CHECK_IN_LOOKAHEAD_HOURS ahead, so it must not
          // claim anything about the rest of the day.
          <ListEmptyState title="No check-in due">
            Your next check-in will appear here when a shift is within{" "}
            {CHECK_IN_LOOKAHEAD_HOURS} hours.
          </ListEmptyState>
        )}
      </div>
    );
  }

  return <CountdownCard shift={relevantShift} />;
}
