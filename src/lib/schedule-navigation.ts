import { Temporal } from "./temporal";

export type SchedulePeriod = "day" | "week" | "month";
export type ScheduleLayout = "calendar" | "list";

export function parseScheduleDate(value: string): Temporal.PlainDate | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

/** The period on screen: the list shows a month and narrow weeks show a day. */
export function getDisplayedSchedulePeriod(
  layout: ScheduleLayout,
  period: SchedulePeriod,
  isNarrow: boolean,
): SchedulePeriod {
  if (layout === "list") return "month";
  return period === "week" && isNarrow ? "day" : period;
}

/** FullCalendar's visible range, available before the calendar mounts. */
export function getScheduleDateRange(
  date: Temporal.PlainDate,
  period: SchedulePeriod,
  {
    monthGrid = false,
    firstDay = 0,
    timeZone = Temporal.Now.timeZoneId(),
  }: { monthGrid?: boolean; firstDay?: number; timeZone?: string } = {},
) {
  const weekOffset = (day: Temporal.PlainDate) =>
    (day.dayOfWeek - firstDay + 7) % 7;
  let start = date;
  let end = date.add({ days: 1 });
  if (period === "week") {
    start = date.subtract({ days: weekOffset(date) });
    end = start.add({ days: 7 });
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
