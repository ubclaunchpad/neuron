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

type RosterAttendanceVolunteer = {
  id: string;
  coveringFor?: { id: string } | null;
  attendance?: ShiftAttendanceSummary | null;
};

export function rosterAttendanceMessage(
  timing: ReturnType<typeof shiftTiming>,
  volunteers: readonly RosterAttendanceVolunteer[],
) {
  if (!timing.started) return null;

  const replaced = new Set(volunteers.map((v) => v.coveringFor?.id));
  const active = volunteers.filter((v) => !replaced.has(v.id));
  if (active.length === 0) return null;

  let missingCount = 0;
  let lateCount = 0;
  let checkedInCount = 0;

  for (const volunteer of active) {
    const status = volunteer.attendance?.status;
    if (!status || status === "absent") {
      missingCount += 1;
    } else {
      checkedInCount += 1;
      if (status === "late") lateCount += 1;
    }
  }

  if (missingCount === 0 && lateCount === 0) return null;

  const total = active.length;
  const detail = `${checkedInCount} of ${total} checked in`;
  const pastWindow = timing.finished || timing.closed;

  if (missingCount > 0 && lateCount > 0) {
    return {
      heading: pastWindow
        ? `${missingCount} didn’t check in · ${lateCount} late`
        : `${missingCount} not checked in · ${lateCount} late`,
      detail,
      tone: pastWindow ? "error" : "warning",
    } as const;
  }

  if (missingCount > 0) {
    const noun = missingCount === 1 ? "volunteer" : "volunteers";
    return {
      heading: pastWindow
        ? `${missingCount} ${noun} didn’t check in`
        : `${missingCount} ${noun} not checked in`,
      detail,
      tone: pastWindow ? "error" : timing.late ? "warning" : "info",
    } as const;
  }

  const noun = lateCount === 1 ? "volunteer" : "volunteers";
  return {
    heading: `${lateCount} ${noun} checked in late`,
    detail,
    tone: "warning",
  } as const;
}
