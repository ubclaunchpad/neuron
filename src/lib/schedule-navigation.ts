import { DAYS_PER_WEEK } from "./schedule-window";
import { Temporal } from "./temporal";
import { isSameTimeZone } from "./time-zone";

export type SchedulePeriod = "day" | "week" | "month";
export type ScheduleLayout = "calendar" | "list";

/**
 * The open shift, and how the calendar last dealt with its date:
 * - `requested`: go to it, unless the calendar has moved since. `moveId`
 *   catches a move that kept the same `focusDate`.
 * - `settled`: done, with the calendar on `focusDate` in this time zone.
 */
export type ShiftSelection = { id: string; focusDate: Temporal.PlainDate } & (
  | { state: "requested"; moveId: number }
  | { state: "settled"; timeZone: string; hasExplicitDate: boolean }
);

/**
 * Whether opening a shift, or changing the time zone while it is open, should
 * move the calendar to the shift's date. The date someone chose always wins,
 * whether it came from the link or from moving the calendar since.
 */
export function shouldFollowShiftDate({
  shift,
  selection,
  timeZone,
  focusDate,
  moveId,
  hasExplicitDate,
}: {
  shift: { id: string; startAt: Temporal.Instant };
  /** null until a shift opened by a link has been handled. */
  selection: ShiftSelection | null;
  timeZone: string;
  focusDate: Temporal.PlainDate;
  moveId: number;
  hasExplicitDate: boolean;
}) {
  if (selection?.id !== shift.id) return !hasExplicitDate;
  if (selection.state === "requested")
    return moveId === selection.moveId && focusDate.equals(selection.focusDate);
  // The link was opened again without its date, as notifications link here.
  if (selection.hasExplicitDate && !hasExplicitDate) return true;
  if (isSameTimeZone(selection.timeZone, timeZone))
    // Moving the calendar writes a date, so without one only a link can have
    // taken it off the day it was on.
    return !hasExplicitDate && !focusDate.equals(selection.focusDate);
  // The zone can put the shift on another day. Only follow it there if the
  // calendar was on its old one.
  return shift.startAt
    .toZonedDateTimeISO(selection.timeZone)
    .toPlainDate()
    .equals(selection.focusDate);
}

export function parseScheduleDate(value: string): Temporal.PlainDate | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

/**
 * FullCalendar's visible range, available before the calendar mounts. A week
 * covers `dayCount` days from `date`, which is already its first visible day.
 */
export function getScheduleDateRange(
  date: Temporal.PlainDate,
  period: SchedulePeriod,
  {
    timeZone,
    monthGrid = false,
    dayCount = DAYS_PER_WEEK,
    firstDay = 0,
  }: {
    timeZone: string;
    monthGrid?: boolean;
    dayCount?: number;
    firstDay?: number;
  },
) {
  const weekOffset = (day: Temporal.PlainDate) =>
    (day.dayOfWeek - firstDay + 7) % 7;
  let start = date;
  let end = date.add({ days: 1 });
  if (period === "week") {
    end = start.add({ days: dayCount });
  } else if (period === "month") {
    start = date.with({ day: 1 });
    end = start.add({ months: 1 });
    if (monthGrid) {
      start = start.subtract({ days: weekOffset(start) });
      end = end.add({ days: (7 - weekOffset(end)) % 7 });
    }
  }
  return {
    start: start.toZonedDateTime(timeZone).toInstant(),
    end: end
      .toZonedDateTime(timeZone)
      .toInstant()
      .subtract({ milliseconds: 1 }),
  };
}

/** Use wall-clock hours so early classes clamp to this day's midnight. */
export function scheduleScrollTime(time: Temporal.PlainTime) {
  return time.hour < 2
    ? "00:00:00"
    : time.subtract({ hours: 2 }).toString({ smallestUnit: "second" });
}

export function closestScheduleDay(
  dates: readonly Temporal.PlainDate[],
  selected: Temporal.PlainDate,
): Temporal.PlainDate | null {
  let closest: Temporal.PlainDate | null = null;
  let closestDistance = Infinity;
  for (const date of dates) {
    const distance = Math.abs(
      selected.until(date, { largestUnit: "days" }).days,
    );
    if (
      distance < closestDistance ||
      (distance === closestDistance &&
        closest &&
        Temporal.PlainDate.compare(date, closest) > 0)
    ) {
      closest = date;
      closestDistance = distance;
    }
  }
  return closest;
}
