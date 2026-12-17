import { Temporal } from "@/lib/temporal";
import type { CalendarApi } from "@fullcalendar/react";
import { CalendarView } from "./constants";

/** The calendar-local date of a FullCalendar `Date`. */
export function toPlainDate(calendar: CalendarApi, date: Date) {
  return Temporal.PlainDate.from(calendar.formatIso(date, true));
}

export function isTimeGridView(viewType: string | undefined) {
  return viewType === CalendarView.Week || viewType === CalendarView.Day;
}
