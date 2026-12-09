"use client";

import {
  FullCalendarControls,
  FullCalendarToolbar,
  useFullCalendarContext,
} from "../fullcalendar";
import { MonthSelect } from "./schedule-month-select";

export function SchedulePageControls() {
  const { controller, currentDate } = useFullCalendarContext();

  return (
    <FullCalendarToolbar>
      <FullCalendarControls />
      <MonthSelect
        value={currentDate.toPlainYearMonth()}
        onValueChange={(month) =>
          controller.gotoDate(month.toPlainDate({ day: 1 }).toString())
        }
      />
    </FullCalendarToolbar>
  );
}
