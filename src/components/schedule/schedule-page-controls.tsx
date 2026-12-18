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
import { ScheduleViewControls } from "./schedule-view-controls";

export function SchedulePageControls() {
  const { selectedDate, selectDate } = useScheduleNavigation();
  const { viewType } = useFullCalendarContext();

  return (
    <FullCalendarToolbar>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FullCalendarControls
          onToday={() => selectDate(Temporal.Now.plainDateISO())}
        />
        <ScheduleDateSelect
          value={selectedDate}
          onValueChange={selectDate}
          showDay={viewType === CalendarView.Day}
        />
      </div>
      <ScheduleViewControls />
    </FullCalendarToolbar>
  );
}
