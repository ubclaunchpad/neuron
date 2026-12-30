import { formatDayHeading, formatMonthDay } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";

/** e.g. "Mon, Jan 25" */
export const dayLabel = (date: string) =>
  formatDayHeading(Temporal.PlainDate.from(date), { showMonth: true });

/** e.g. "Jan 25" */
export const monthDay = (date: string) =>
  formatMonthDay(Temporal.PlainDate.from(date));
