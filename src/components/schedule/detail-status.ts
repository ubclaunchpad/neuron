import { formatTime as formatTimeIn } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { isExpectedAttendee } from "@/models/attendance";
import { CHECK_IN, type shiftTiming } from "@/models/check-in";
import { AttendanceStatus, type UserStatus } from "@/models/interfaces";
import { coveragePhase } from "@/components/coverage/detail-status";
import type {
  ListShift,
  ListShiftWithPersonalStatus,
  ListShiftWithRosterStatus,
  ShiftAttendanceSummary,
  ShiftCoverageSummary,
} from "@/models/shift";

/** The shift's place in its day, as the status badge names it. */
export function shiftBadge(
  cancelled: boolean,
  {
    finished,
    started,
    soon,
  }: Pick<ReturnType<typeof shiftTiming>, "finished" | "started" | "soon">,
) {
  if (cancelled) return { label: "Cancelled", color: "error" } as const;
  if (finished) return { label: "Complete", color: "success" } as const;
  if (started) return { label: "In progress", color: "warning" } as const;
  return { label: soon ? "Starting soon" : "Upcoming", color: "info" } as const;
}

export function attendanceMessage(
  start: Temporal.Instant,
  timing: ReturnType<typeof shiftTiming>,
  attendance: ShiftAttendanceSummary | null | undefined,
  requested: boolean,
  timeZone: string,
) {
  const formatTime = (value: Temporal.Instant) =>
    formatTimeIn(value, { timeZone });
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

export type RosterAttendanceVolunteer = {
  id: string;
  status: UserStatus;
  coveringFor?: { id: string } | null;
  attendance?: ShiftAttendanceSummary | null;
};

export type RosterAttendanceSummary = {
  activeCount: number;
  expectedCount: number;
  checkedInCount: number;
  lateCount: number;
  excusedCount: number;
  missingCount: number;
};

export function summarizeRosterAttendance(
  volunteers: readonly RosterAttendanceVolunteer[],
): RosterAttendanceSummary {
  // Server hydration already drops replaced requesters; keep this guard so
  // callers passing an unpruned volunteer list don't double-count swaps.
  const replaced = new Set(
    volunteers
      .map((v) => v.coveringFor?.id)
      .filter((id): id is string => Boolean(id)),
  );
  let activeCount = 0;
  let checkedInCount = 0;
  let lateCount = 0;
  let excusedCount = 0;
  let missingCount = 0;

  for (const volunteer of volunteers) {
    if (replaced.has(volunteer.id)) continue;
    if (!isExpectedAttendee(volunteer)) continue;

    const status = volunteer.attendance?.status;
    activeCount += 1;
    if (!status || status === "absent") {
      missingCount += 1;
    } else if (status === "excused") {
      excusedCount += 1;
    } else {
      checkedInCount += 1;
      if (status === "late") lateCount += 1;
    }
  }

  return {
    activeCount,
    expectedCount: checkedInCount + missingCount,
    checkedInCount,
    lateCount,
    excusedCount,
    missingCount,
  };
}

export function formatRosterAttendanceSummary(
  summary: RosterAttendanceSummary,
): string {
  const base = `${summary.checkedInCount} of ${summary.expectedCount} checked in`;
  if (summary.excusedCount > 0) {
    return `${base} · ${summary.excusedCount} excused`;
  }
  return base;
}

export function rosterAttendanceMessage(
  timing: ReturnType<typeof shiftTiming>,
  volunteers: readonly RosterAttendanceVolunteer[],
) {
  if (!timing.started) return null;

  const summary = summarizeRosterAttendance(volunteers);
  if (summary.activeCount === 0) return null;

  const { missingCount, lateCount } = summary;
  if (missingCount === 0 && lateCount === 0) return null;

  const detail = formatRosterAttendanceSummary(summary);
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

type StaffingShift =
  | ListShift
  | ListShiftWithPersonalStatus
  | ListShiftWithRosterStatus;

// The phase the side panel and dashboard give a request, so the card agrees
// with them: an open request expires once the shift starts, and one whose
// requester checked in no longer needs anyone.
function requestPhase(
  request: ShiftCoverageSummary,
  { started, canceled }: { started: boolean; canceled: boolean },
) {
  return coveragePhase(
    request.status,
    started,
    canceled,
    !!request.coveredByVolunteer,
    request.requesterCheckedIn,
  );
}

/**
 * One line on who covers a shift, from what the shift list already loaded:
 * the whole roster for staff who see every shift, the viewer's own place for
 * volunteers, and nothing for anyone else. A volunteer's line turns to the
 * past once the shift is over.
 */
export function shiftStaffingSummary(
  shift: StaffingShift,
  viewerId: string | undefined,
  { started, finished }: { started: boolean; finished: boolean },
): string | null {
  const timing = { started, canceled: shift.canceled };

  if ("coverageRequests" in shift) {
    // Everyone the side panel lists, including deactivated volunteers, whose
    // requests for cover still stand.
    const count = shift.attendance.length;
    const open = shift.coverageRequests.filter(
      (request) => requestPhase(request, timing) === "open",
    ).length;
    const volunteers =
      count === 0
        ? "No volunteers"
        : `${count} ${count === 1 ? "volunteer" : "volunteers"}`;
    if (!open) return volunteers;
    return `${volunteers} · ${open} ${open === 1 ? "needs" : "need"} cover`;
  }

  // Nobody was on, or missed, a shift that never ran.
  if (!("assigned" in shift) || !viewerId || shift.canceled) return null;
  const request = shift.coverageRequest;
  const phase = request && requestPhase(request, timing);
  if (request?.requestingVolunteer.id === viewerId) {
    if (phase === "resolved") {
      return finished
        ? "Someone covered for you"
        : "Someone is covering for you";
    }
    if (phase === "open") return "You asked for cover";
    // Otherwise nobody took the shift, and it stays the requester's.
  }
  const covering =
    phase === "resolved" && request?.coveredByVolunteer?.id === viewerId;
  if (!shift.assigned && !covering) return null;
  if (!finished) {
    return covering ? "You’re covering this shift" : "You’re on this shift";
  }
  // Matches the side panel, which counts a shift with no check-in as missed.
  const attended = shift.attendance?.status;
  if (attended === AttendanceStatus.excused) return "You were excused";
  if (!attended || attended === AttendanceStatus.absent) {
    return "You missed this shift";
  }
  return covering ? "You covered this shift" : "You were on this shift";
}
