"use client";

import { Temporal, jsDateToInstant } from "@/lib/temporal";
import { FullCalendar } from "@/components/fullcalendar";
import { useFullCalendarContext } from "@/components/fullcalendar/fullcalendar-context";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { type EventClickArg } from "@fullcalendar/core";
import { useEffect, useState } from "react";

export function ScheduleCalendarView() {
  const { calendarApi } = useFullCalendarContext();
  const { selectedDate, setSelectedDate, openAsideFor } = useSchedulePage();
  const [dateRange, setDateRange] = useState<{
    start: Temporal.Instant;
    end: Temporal.Instant;
  }>(() => {
    const now = Temporal.Now.instant();
    return { start: now, end: now };
  });

  // Render calendar in appropriate view
  useEffect(() => {
    if (!calendarApi) return;

    if (calendarApi.getDate().toISOString() !== selectedDate.toISOString()) {
      queueMicrotask(() => {
        calendarApi.gotoDate(selectedDate);
      });
    }
  }, [selectedDate]);

  const { shifts: scheduleShifts } = useShiftRange(dateRange);

  const handleEventClick = (info: EventClickArg) => {
    openAsideFor(info.event.id);
    setSelectedDate(info.event.start!);
  };

  return (
    <FullCalendar
      initialDate={selectedDate}
      eventClick={handleEventClick}
      events={scheduleShifts.map((shift) => ({
        id: shift.id,
        title: shift.className,
        start: shift.startAt.toString(),
        end: shift.endAt.toString(),
      }))}
      datesSet={({ start, end }) => {
        setDateRange({
          start: jsDateToInstant(start),
          end: jsDateToInstant(end),
        });
        setSelectedDate(start);
      }}
    />
  );
}
