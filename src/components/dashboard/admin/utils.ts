import type { Temporal } from "@/lib/temporal";
import { shiftTiming } from "@/models/check-in";
import type { ListShift } from "@/models/shift";

function shiftPriority(shift: ListShift, now: Temporal.Instant): number {
  if (shift.canceled) return 3;
  const state = shiftTiming(shift.startAt, shift.endAt, now);
  if (state.started && !state.finished) return 0;
  return state.started ? 2 : 1;
}

export function sortTodayShifts(
  shifts: readonly ListShift[],
  now: Temporal.Instant,
): ListShift[] {
  return [...shifts].sort(
    (a, b) =>
      shiftPriority(a, now) - shiftPriority(b, now) ||
      a.startAt.epochMilliseconds - b.startAt.epochMilliseconds,
  );
}
