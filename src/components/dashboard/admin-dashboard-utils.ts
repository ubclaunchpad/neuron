import { shiftTiming } from "@/components/schedule/detail-status";
import type { Temporal } from "@/lib/temporal";
import type { ListShift, ListShiftWithRosterStatus } from "@/models/shift";
import type { EmbeddedVolunteer } from "@/models/volunteer";

export type AttendanceAlert = {
  shift: ListShiftWithRosterStatus;
  volunteer: EmbeddedVolunteer;
  kind: "missing" | "late";
  elapsedMinutes: number;
  finished: boolean;
  closed: boolean;
  endedMinutesAgo: number | null;
  lateMinutes: number | null;
};

export function isRosterShift(
  shift: ListShift,
): shift is ListShiftWithRosterStatus {
  return "attendance" in shift && Array.isArray(shift.attendance);
}

export function hasCheckedIn(
  entry: ListShiftWithRosterStatus["attendance"][number],
): boolean {
  return (
    entry.attendance?.status === "present" ||
    entry.attendance?.status === "late"
  );
}

export function formatElapsed(minutes: number): string {
  const safe = Math.max(0, minutes);
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function shiftPriority(shift: ListShift, now: Temporal.Instant): number {
  if (shift.canceled) return 3;
  const state = shiftTiming(shift.startAt, shift.endAt, now);
  if (state.started && !state.finished) return 0;
  if (!state.started) return 1;
  return 2;
}

function alertPriority(item: AttendanceAlert): number {
  if (item.kind === "missing" && !item.finished) return 0;
  if (item.kind === "missing") return 1;
  return 2;
}

export function buildAttendanceAlerts(
  shifts: ListShift[],
  now: Temporal.Instant,
): AttendanceAlert[] {
  const alerts: AttendanceAlert[] = [];

  for (const shift of shifts) {
    if (shift.canceled || !isRosterShift(shift)) continue;
    const state = shiftTiming(shift.startAt, shift.endAt, now);
    if (!state.started) continue;

    const elapsedMinutes = Math.floor(state.elapsed / 60000);
    const endedMinutesAgo = state.finished
      ? Math.floor(
          (now.epochMilliseconds - shift.endAt.epochMilliseconds) / 60000,
        )
      : null;

    for (const entry of shift.attendance) {
      const status = entry.attendance?.status;
      if ((!status || status === "absent") && (state.late || state.finished)) {
        alerts.push({
          shift,
          volunteer: entry.volunteer,
          kind: "missing",
          elapsedMinutes,
          finished: state.finished,
          closed: state.closed,
          endedMinutesAgo,
          lateMinutes: null,
        });
      } else if (status === "late") {
        const checkedInAt = entry.attendance?.checkedInAt;
        const lateMinutes = checkedInAt
          ? Math.floor(
              (checkedInAt.epochMilliseconds -
                shift.startAt.epochMilliseconds) /
                60000,
            )
          : null;
        alerts.push({
          shift,
          volunteer: entry.volunteer,
          kind: "late",
          elapsedMinutes,
          finished: state.finished,
          closed: state.closed,
          endedMinutesAgo,
          lateMinutes,
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    const priorityDiff = alertPriority(a) - alertPriority(b);
    if (priorityDiff !== 0) return priorityDiff;
    return (
      a.shift.startAt.epochMilliseconds - b.shift.startAt.epochMilliseconds
    );
  });
}
