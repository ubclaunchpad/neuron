import { formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import type { ShiftAttendanceSummary } from "@/models/shift";
import { CHECK_IN } from "@/models/check-in";

export function shiftTiming(
  start: Temporal.Instant,
  end: Temporal.Instant,
  now: Temporal.Instant,
) {
  const elapsed = now.epochMilliseconds - start.epochMilliseconds;
  const started = elapsed >= 0;
  const finished = now.epochMilliseconds >= end.epochMilliseconds;
  const soon = elapsed >= -60 * 60000 && !started;
  const late = elapsed > CHECK_IN.lateAfter * 60000;
  const closed = elapsed > CHECK_IN.close * 60000;
  const untilOpen = -elapsed - CHECK_IN.early * 60000;
  return {
    end,
    started,
    finished,
    soon,
    late,
    closed,
    elapsed,
    untilOpen,
    canCheckIn: untilOpen <= 0 && !closed && !finished,
  };
}
export function attendanceMessage(
  start: Temporal.Instant,
  timing: ReturnType<typeof shiftTiming>,
  attendance: ShiftAttendanceSummary | null | undefined,
  requested: boolean,
) {
  const { started, finished, soon, late, closed, elapsed, canCheckIn } = timing;
  const deadline = start.add({ minutes: CHECK_IN.close });
  const closes = formatTime(
    timing.end.epochMilliseconds < deadline.epochMilliseconds
      ? timing.end
      : deadline,
  );
  const when =
    "Class " + (started ? "started" : "starts") + " at " + formatTime(start);
  if (attendance && attendance.status !== "absent") {
    const checked =
      (attendance.status === "late"
        ? "Checked in late"
        : attendance.status === "excused"
          ? "Excused"
          : "Checked in") +
      (attendance.checkedInAt
        ? " at " + formatTime(attendance.checkedInAt)
        : "");
    return {
      heading: finished ? "Shift complete" : checked,
      detail: finished ? checked : when,
      tone: attendance.status === "late" ? "warning" : "success",
    } as const;
  }
  if (finished || attendance?.status === "absent")
    return {
      heading: "Missed shift",
      detail: "You didn’t check in",
      tone: "error",
    } as const;
  if (closed)
    return {
      heading: "Missed check-in",
      detail: "Check-in closed at " + closes,
      tone: "error",
    } as const;
  if (requested)
    return {
      heading: started ? "Nobody took your shift" : "Coverage requested",
      detail: started
        ? "Check in by " + closes
        : canCheckIn
          ? "Checking in closes your request."
          : "You’re assigned until someone takes your shift.",
      tone: late ? "warning" : "info",
    } as const;
  if (!soon && !started) return null;
  if (!canCheckIn)
    return {
      heading:
        "Check-in at " +
        formatTime(start.subtract({ minutes: CHECK_IN.early })),
      detail: when,
      tone: "info",
    } as const;
  const minutes = Math.ceil(Math.abs(elapsed) / 60000);
  return {
    heading: (late ? "Check in by " : "Check-in until ") + closes,
    detail: minutes
      ? started
        ? "Class started " + minutes + " min ago"
        : "Class starts in " + minutes + " min"
      : when,
    tone: late ? "warning" : "info",
  } as const;
}
