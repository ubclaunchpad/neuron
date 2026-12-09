"use client";

import {
  CalendarView,
  FullCalendarControls,
  FullCalendarToolbar,
  useFullCalendarContext,
} from "../fullcalendar";
import { Temporal } from "@/lib/temporal";
import { ScheduleDateSelect } from "./schedule-date-select";
import { useSchedulePage } from "./schedule-page-context";

export function SchedulePageControls() {
  const { selectedDate, selectDate } = useSchedulePage();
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
