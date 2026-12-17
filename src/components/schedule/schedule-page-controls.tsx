"use client";

import {
  CalendarView,
  FullCalendarControls,
  FullCalendarToolbar,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import { Temporal } from "@/lib/temporal";
import { ScheduleDateSelect } from "./schedule-date-select";
import { useScheduleNavigation } from "./schedule-navigation-context";

export function SchedulePageControls() {
  const { selectedDate, selectDate } = useScheduleNavigation();
  const { viewType } = useFullCalendarContext();

  return (
    <FullCalendarToolbar>
      <FullCalendarControls
        onToday={() => selectDate(Temporal.Now.plainDateISO())}
      />
      <ScheduleDateSelect
        value={selectedDate}
        onValueChange={selectDate}
        showDay={viewType === CalendarView.Day}
      />
    </FullCalendarToolbar>
  );
}
