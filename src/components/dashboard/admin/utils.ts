import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatMonthDay } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { isSameTimeZone, timeZoneLabel } from "@/lib/time-zone";
import { shiftTiming } from "@/models/check-in";
import type { ListShift } from "@/models/shift";

function shiftPriority(shift: ListShift, now: Temporal.Instant): number {
  const state = shiftTiming(shift.startAt, shift.endAt, now);
  if (state.started && !state.finished) return 0;
  return state.started ? 2 : 1;
}

export function sortTodayShifts(
  shifts: readonly ListShift[],
  now: Temporal.Instant,
): ListShift[] {
  return shifts
    .filter((shift) => !shift.canceled)
    .sort(
      (a, b) =>
        shiftPriority(a, now) - shiftPriority(b, now) ||
        a.startAt.epochMilliseconds - b.startAt.epochMilliseconds,
    );
}

/**
 * e.g. "Dec 28 (Vancouver time)", or null in the scheduling zone. Elsewhere the
 * program's day covers different hours from the reader's, so it isn't "today"
 * even while the two dates match.
 */
export function programDayLabel(
  programToday: Temporal.PlainDate,
  timeZone: string,
): string | null {
  return isSameTimeZone(timeZone, NEURON_TIMEZONE)
    ? null
    : `${formatMonthDay(programToday)} (${timeZoneLabel(NEURON_TIMEZONE)})`;
}
