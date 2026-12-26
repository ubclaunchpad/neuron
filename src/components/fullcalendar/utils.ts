import { Temporal } from "@/lib/temporal";
import type { CalendarApi } from "@fullcalendar/react";
import { CalendarView } from "./constants";

/** The calendar-local date of a FullCalendar `Date`. */
export function toPlainDate(calendar: CalendarApi, date: Date) {
  // Without the time: at UTC+0 it ends in "Z", which PlainDate rejects.
  return Temporal.PlainDate.from(calendar.formatIso(date).slice(0, 10));
}

/** The calendar-local clock time of a FullCalendar `Date`. */
export function toPlainTime(calendar: CalendarApi, date: Date) {
  // Without the offset, for the same reason.
  return Temporal.PlainTime.from(calendar.formatIso(date).slice(11, 19));
}

export function isTimeGridView(viewType: string | undefined) {
  return viewType === CalendarView.Week || viewType === CalendarView.Day;
}

const EPOCH = Temporal.PlainDate.from("1970-01-01");

/** Shading belongs to the date, so columns keep theirs as the days slide. */
export function isShadedDay(date: Temporal.PlainDate) {
  return EPOCH.until(date).days % 2 === 0;
}
