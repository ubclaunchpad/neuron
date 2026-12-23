import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "./check-in";
import { AttendanceStatus, UserStatus } from "./interfaces";
import type { Shift, ShiftAttendanceSummary } from "./shift";
import { getEmbeddedVolunteer, type EmbeddedVolunteer } from "./volunteer";

export type AttendanceAlertStatus =
  | "overdue"
  | "missed-check-in"
  | "missed-shift"
  | "late";

export type AttendanceAlert = {
  shiftId: string;
  className: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  volunteer: EmbeddedVolunteer;
  status: AttendanceAlertStatus;
  checkedInAt: Temporal.Instant | null;
};

const missingStatusSeverity: Record<
  Exclude<AttendanceAlertStatus, "late">,
  number
> = {
  overdue: 0,
  "missed-check-in": 1,
  "missed-shift": 2,
};

/**
 * Whether a volunteer should be included in roster attendance tracking.
 * Inactive/deactivated accounts cannot sign in or check in, so they are
 * excluded unless they already have a recorded non-absent attendance entry.
 */
export function isExpectedAttendee(volunteer: {
  status: UserStatus;
  attendance?: ShiftAttendanceSummary | null;
}): boolean {
  if (volunteer.status === UserStatus.active) return true;
  const attendanceStatus = volunteer.attendance?.status;
  return Boolean(
    attendanceStatus && attendanceStatus !== AttendanceStatus.absent,
  );
}

/**
 * Advance a server-reported alert status forward using client-side timing
 * between refetches, without ever downgrading if the client clock lags.
 */
export function resolveLiveAlertStatus(
  serverStatus: AttendanceAlertStatus,
  timing: ReturnType<typeof shiftTiming>,
): AttendanceAlertStatus {
  if (serverStatus === "late") return "late";
  const clientStatus: Exclude<AttendanceAlertStatus, "late"> = timing.finished
    ? "missed-shift"
    : timing.closed
      ? "missed-check-in"
      : "overdue";
  return missingStatusSeverity[clientStatus] >
    missingStatusSeverity[serverStatus]
    ? clientStatus
    : serverStatus;
}

function attendanceAlertPriority(alert: AttendanceAlert): number {
  switch (alert.status) {
    case "overdue":
    case "missed-check-in":
      return 0;
    case "missed-shift":
      return 1;
    case "late":
      return 2;
  }
}

export function buildAttendanceAlerts(
  shifts: readonly Shift[],
  now: Temporal.Instant,
): AttendanceAlert[] {
  const alerts: AttendanceAlert[] = [];

  for (const s of shifts) {
    if (s.canceled) continue;
    const timing = shiftTiming(s.startAt, s.endAt, now);
    if (!timing.started) continue;

    for (const volunteer of s.volunteers) {
      if (!isExpectedAttendee(volunteer)) continue;
      const status = volunteer.attendance?.status;
      if (
        (!status || status === AttendanceStatus.absent) &&
        (timing.late || timing.finished)
      ) {
        alerts.push({
          shiftId: s.id,
          className: s.class.name,
          startAt: s.startAt,
          endAt: s.endAt,
          volunteer: getEmbeddedVolunteer(volunteer),
          status: timing.finished
            ? "missed-shift"
            : timing.closed
              ? "missed-check-in"
              : "overdue",
          checkedInAt: null,
        });
      } else if (status === AttendanceStatus.late) {
        alerts.push({
          shiftId: s.id,
          className: s.class.name,
          startAt: s.startAt,
          endAt: s.endAt,
          volunteer: getEmbeddedVolunteer(volunteer),
          status: "late",
          checkedInAt: volunteer.attendance?.checkedInAt ?? null,
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    const priorityDiff =
      attendanceAlertPriority(a) - attendanceAlertPriority(b);
    if (priorityDiff !== 0) return priorityDiff;
    const startDiff = a.startAt.epochMilliseconds - b.startAt.epochMilliseconds;
    if (startDiff !== 0) return startDiff;
    return `${a.volunteer.name} ${a.volunteer.lastName}`.localeCompare(
      `${b.volunteer.name} ${b.volunteer.lastName}`,
    );
  });
}
