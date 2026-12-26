"use client";

import {
  FullCalendarControls,
  FullCalendarToolbar,
} from "@/components/fullcalendar";
import { Temporal } from "@/lib/temporal";
import { formatWeekLabel } from "@/lib/schedule-window";
import { ScheduleDateSelect } from "./schedule-date-select";
import { useScheduleNavigation } from "./schedule-navigation-context";
import { ScheduleViewControls } from "./schedule-view-controls";

export function SchedulePageControls() {
  const {
    selectedDate,
    focusDate,
    selectDate,
    dayCount,
    stepPage,
    displayedPeriod: period,
  } = useScheduleNavigation();
  const stepLabel =
    period === "week" ? formatWeekLabel(dayCount).toLowerCase() : period;

  return (
    <FullCalendarToolbar>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <FullCalendarControls
          stepLabel={stepLabel}
          onStep={stepPage}
          onToday={() => selectDate(Temporal.Now.plainDateISO())}
        />
        <ScheduleDateSelect
          value={period === "week" ? focusDate : selectedDate}
          onValueChange={selectDate}
          showDay={period === "day"}
        />
      </div>
      <ScheduleViewControls />
    </FullCalendarToolbar>
  );
}
