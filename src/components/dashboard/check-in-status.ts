import { Temporal } from "@/lib/temporal";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { CHECK_IN, shiftTiming } from "@/models/check-in";

const CONFIRMATION_MS = 60_000;

export function isDashboardCheckInShift(
  shift: ListShiftWithPersonalStatus,
  now: Temporal.Instant,
) {
  if (!("attendance" in shift) || shift.canceled || shift.assigned === false)
    return false;
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  if (-timing.elapsed >= 12 * 60 * 60 * 1000) return false;
  if (shift.attendance) {
    const { status, checkedInAt } = shift.attendance;
    if (status === "absent") return false;
    // Keep the confirmation through the class, even after the window closes. A
    // check-in in the last moments of a class still gets time to be read.
    return (
      !timing.finished ||
      (!!checkedInAt &&
        now.epochMilliseconds - checkedInAt.epochMilliseconds < CONFIRMATION_MS)
    );
  }
  return !timing.finished && !timing.closed;
}

/** When the tile next changes: check-in opens, check-in closes or class ends. */
export function nextCheckInChange(
  { startAt, endAt }: Pick<ListShiftWithPersonalStatus, "startAt" | "endAt">,
  now: Temporal.Instant,
): Temporal.Instant | undefined {
  return [
    startAt.subtract({ minutes: CHECK_IN.early }),
    // The closing minute is inclusive, so the change comes just after it.
    startAt.add({ minutes: CHECK_IN.close, milliseconds: 1 }),
    endAt,
  ]
    .filter((change) => Temporal.Instant.compare(change, now) > 0)
    .sort((a, b) => Temporal.Instant.compare(a, b))[0];
}
