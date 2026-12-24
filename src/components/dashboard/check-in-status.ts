import type { Temporal } from "@/lib/temporal";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { shiftTiming } from "@/models/check-in";

/** How far ahead the dashboard surfaces a shift's check-in countdown. */
export const CHECK_IN_LOOKAHEAD_HOURS = 12;

export function isDashboardCheckInShift(
  shift: ListShiftWithPersonalStatus,
  now: Temporal.Instant,
) {
  if (!("attendance" in shift) || shift.canceled || shift.assigned === false)
    return false;
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  if (
    timing.finished ||
    -timing.elapsed >= CHECK_IN_LOOKAHEAD_HOURS * 60 * 60 * 1000
  )
    return false;
  // Keep the checked-in confirmation through the class, even after the window closes.
  if (shift.attendance) return shift.attendance.status !== "absent";
  return !timing.closed;
}
