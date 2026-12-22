import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift, ListShiftWithRosterStatus } from "@/models/shift";

export function isRosterShift(
  shift: ListShift,
): shift is ListShiftWithRosterStatus {
  return "attendance" in shift && Array.isArray(shift.attendance);
}

export function shiftPriority(shift: ListShift, now: Temporal.Instant): number {
  if (shift.canceled) return 3;
  const state = shiftTiming(shift.startAt, shift.endAt, now);
  if (state.started && !state.finished) return 0;
  if (!state.started) return 1;
  return 2;
}

export function sortTodayShifts(
  shifts: readonly ListShift[],
  now: Temporal.Instant,
): ListShift[] {
  return [...shifts].sort((a, b) => {
    const priorityDiff = shiftPriority(a, now) - shiftPriority(b, now);
    if (priorityDiff !== 0) return priorityDiff;
    return a.startAt.epochMilliseconds - b.startAt.epochMilliseconds;
  });
}
