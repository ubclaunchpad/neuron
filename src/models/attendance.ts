import type { Temporal } from "@/lib/temporal";
import { CHECK_IN } from "./check-in";
import { AttendanceStatus } from "./interfaces";
import type { Shift } from "./shift";
import { getEmbeddedVolunteer, type EmbeddedVolunteer } from "./volunteer";

export type AttendanceAlertKind = "missing" | "late";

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
  kind: AttendanceAlertKind;
  status: AttendanceAlertStatus;
  checkedInAt: Temporal.Instant | null;
};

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
    const elapsedMs = now.epochMilliseconds - s.startAt.epochMilliseconds;
    if (elapsedMs < 0) continue;

    const finished = now.epochMilliseconds >= s.endAt.epochMilliseconds;
    const late = elapsedMs > CHECK_IN.lateAfter * 60_000;
    const closed = elapsedMs > CHECK_IN.close * 60_000;

    for (const volunteer of s.volunteers) {
      const status = volunteer.attendance?.status;
      if (
        (!status || status === AttendanceStatus.absent) &&
        (late || finished)
      ) {
        alerts.push({
          shiftId: s.id,
          className: s.class.name,
          startAt: s.startAt,
          endAt: s.endAt,
          volunteer: getEmbeddedVolunteer(volunteer),
          kind: "missing",
          status: finished
            ? "missed-shift"
            : closed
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
          kind: "late",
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
