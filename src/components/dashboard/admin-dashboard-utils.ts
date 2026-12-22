import { shiftTiming } from "@/components/schedule/detail-status";
import type { Temporal } from "@/lib/temporal";
import type { ListShift, ListShiftWithRosterStatus } from "@/models/shift";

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
