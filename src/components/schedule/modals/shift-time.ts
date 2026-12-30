import { formatTime, formatWeekdayDate } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { timeZoneSuffix } from "@/lib/time-zone";

/** e.g. "Monday, October 4" and "10:00 a.m. to 11:00 a.m. (Toronto time)" */
export function describeShiftTime(
  { startAt, endAt }: { startAt: Temporal.Instant; endAt: Temporal.Instant },
  timeZone: string,
) {
  return {
    day: formatWeekdayDate(startAt, { timeZone }),
    hours: `${formatTime(startAt, { timeZone })} to ${formatTime(endAt, { timeZone })}${timeZoneSuffix(timeZone)}`,
  };
}
