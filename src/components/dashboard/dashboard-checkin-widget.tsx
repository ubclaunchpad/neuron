"use client";

import { formatDateTime, formatTimeRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { useCheckInMutation } from "@/components/schedule/use-check-in-mutation";
import { attendanceMessage } from "@/components/schedule/detail-status";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";
import {
  TimeZoneAbbreviation,
  useAwayTimeZoneAbbreviation,
} from "@/components/ui/time-zone-abbreviation";
import Link from "next/link";
import { isDashboardCheckInShift, nextCheckInChange } from "./check-in-status";
import { CHECK_IN, shiftTiming } from "@/models/check-in";
import { getDashboardShiftRange } from "./shift-range";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { Check, CheckCircle2Icon, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useId, useState } from "react";
import type { CheckInInput } from "@/models/api/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";

type DashboardCheckIn = {
  shift: ListShiftWithPersonalStatus;
  /** The time `shift` was chosen at, so the tile's states change with it. */
  now: Temporal.Instant;
  /** A check-in for `shift` is in flight, from this tile or the shift list. */
  checkingIn: boolean;
};

function countdownTo(target: Temporal.Instant, now: Temporal.Instant) {
  const totalSeconds = Math.max(
    0,
    Math.floor(now.until(target).total({ unit: "seconds" })),
  );
  const days = Math.floor(totalSeconds / (60 * 60 * 24));
  const hours = Math.floor((totalSeconds % (60 * 60 * 24)) / (60 * 60));
  const minutes = Math.floor((totalSeconds % (60 * 60)) / 60);
  return { days, hours, minutes };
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

function CheckInActiveCard({ shift, now, checkingIn }: DashboardCheckIn) {
  const timeZone = useDisplayTimeZone();
  const zone = useAwayTimeZoneAbbreviation(shift.startAt, timeZone);
  const detailsId = useId();
  const messageId = useId();
  const checkIn = useCheckInMutation({ showSuccessToast: false });
  // Only a confirmed server response can move the tile to its success state.
  // The mutation records it on the cached shift just before it settles.
  const { attendance } = shift;
  const checkedIn = !!attendance && attendance.status !== "absent";
  const pending = checkingIn && !checkedIn;
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const message = attendanceMessage(
    shift.startAt,
    timing,
    attendance,
    shift.coverageRequest?.status === "open",
    timeZone,
  );
  const retry = checkIn.isError && !checkedIn && !pending && timing.canCheckIn;
  const unavailable = checkedIn || pending || !timing.canCheckIn;
  const showMessage = !checkedIn && (timing.canCheckIn || !pending);
  const title = checkedIn
    ? // Once the class ends, the heading no longer says they checked in.
      ((timing.finished ? message?.detail : message?.heading) ?? "Checked in")
    : pending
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
        data-state={checkedIn ? "checked-in" : pending ? "pending" : "ready"}
        aria-disabled={unavailable}
        aria-busy={pending || undefined}
        aria-label={`${title} · ${shift.className}`}
        // The label replaces the tile's text, so describe it with the time,
        // its zone and the check-in message.
        aria-describedby={showMessage ? `${detailsId} ${messageId}` : detailsId}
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
          pending && "cursor-wait",
        )}
      >
        <span
          className={cn(
            "flex gap-2 font-display text-xl leading-tight font-semibold tracking-tight",
            checkedIn ? "flex-col items-start text-lg" : "items-center",
          )}
        >
          {pending ? (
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
          <span id={detailsId}>
            {formatTimeRange(shift.startAt, shift.endAt, { timeZone })}
            {zone && (
              <>
                {" "}
                <TimeZoneAbbreviation abbreviation={zone} timeZone={timeZone} />
              </>
            )}
          </span>
        </span>
        {/* Past closing the message says they missed it. Wait for the server. */}
        {showMessage && (
          <span id={messageId} className="text-xs leading-5">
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
            : pending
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

export function DashboardCheckInWidget({
  shift,
  now,
  checkingIn,
}: DashboardCheckIn) {
  const timeZone = useDisplayTimeZone();
  const zone = useAwayTimeZoneAbbreviation(shift.startAt, timeZone);
  const checkInOpensAt = shift.startAt.subtract({ minutes: CHECK_IN.early });
  const { days, hours, minutes } = countdownTo(checkInOpensAt, now);

  // Switch to check-in card once window opens
  if (Temporal.Instant.compare(now, checkInOpensAt) >= 0) {
    return (
      <WithPermission permissions={{ permission: { shifts: ["check-in"] } }}>
        <CheckInActiveCard
          key={shift.id}
          shift={shift}
          now={now}
          checkingIn={checkingIn}
        />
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
        {shift.className} • {formatDateTime(shift.startAt, { timeZone })}
        {zone && (
          <>
            {" "}
            <TimeZoneAbbreviation abbreviation={zone} timeZone={timeZone} />
          </>
        )}
      </p>
    </div>
  );
}

/**
 * The shift the dashboard should offer a check-in countdown or action for, or
 * undefined while none is coming up (or the shifts query has no data yet).
 */
export function useDashboardCheckIn(): DashboardCheckIn | undefined {
  const [now, setNow] = useState(() => Temporal.Now.instant());
  const { shifts } = useShiftRange(getDashboardShiftRange(now));

  // The window can close while a check-in is on its way. Keep its shift until
  // the server answers.
  const checkingInIds = useMutationState({
    filters: {
      mutationKey: getMutationKey(clientApi.shift.checkIn),
      status: "pending",
    },
    select: (mutation) => (mutation.state.variables as CheckInInput).shiftId,
  });

  // Find the earliest upcoming shift within 12 hours or currently active
  const shift = (shifts as ListShiftWithPersonalStatus[]).find(
    (s) => isDashboardCheckInShift(s, now) || checkingInIds.includes(s.id),
  );

  // Tick faster while the tile says how long ago class started, and wake
  // exactly when the tile changes.
  const open =
    shift && shiftTiming(shift.startAt, shift.endAt, now).untilOpen <= 0;
  const tickMs = open ? 10_000 : 30_000;
  const nextChange = shift && nextCheckInChange(shift, now)?.epochMilliseconds;
  useEffect(() => {
    const current = Temporal.Now.instant().epochMilliseconds;
    const wakeAt = Math.min(current + tickMs, nextChange ?? Infinity);
    const id = setTimeout(
      () => {
        // A timer can fire slightly early. Never land just before the change.
        const time = Temporal.Now.instant().epochMilliseconds;
        setNow(Temporal.Instant.fromEpochMilliseconds(Math.max(time, wakeAt)));
      },
      Math.max(0, wakeAt - current),
    );
    return () => clearTimeout(id);
  }, [now, nextChange, tickMs]);

  return shift && { shift, now, checkingIn: checkingInIds.includes(shift.id) };
}
