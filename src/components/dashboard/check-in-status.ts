import type { Temporal } from "@/lib/temporal";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { shiftTiming } from "@/components/schedule/detail-status";

export function isDashboardCheckInShift(
  shift: ListShiftWithPersonalStatus,
  now: Temporal.Instant,
) {
  if (!("attendance" in shift) || shift.canceled || shift.assigned === false)
    return false;
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  if (timing.finished || -timing.elapsed >= 12 * 60 * 60 * 1000) return false;
  // Keep the checked-in confirmation through the class, even after the window closes.
  if (shift.attendance) return shift.attendance.status !== "absent";
  return !timing.closed;
}
