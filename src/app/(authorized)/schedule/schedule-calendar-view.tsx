"use client";

import {
  CalendarView,
  FullCalendar,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { Temporal } from "@/lib/temporal";
import type {
  DatesSetInfo,
  EventClickInfo,
  PluginInput,
} from "@fullcalendar/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScheduleView } from "./page";
import { scheduleListPlugin } from "./schedule-list-view";

const SCHEDULE_PLUGINS: PluginInput[] = [scheduleListPlugin];

export function ScheduleCalendarView({
  currentView,
}: {
  currentView: ScheduleView;
}) {
  const { controller, isNarrow } = useFullCalendarContext();
  const { shifts, openAsideFor, setDateRange } = useSchedulePage();

  const [initialView] = useState(() =>
    currentView === "list" ? CalendarView.List : CalendarView.Week,
  );
  const [initialDate] = useState(() => Temporal.Now.plainDateISO().toString());

  useEffect(() => {
    const activeType = controller.view?.type;
    if (!activeType) return;

    if (currentView === "list" && activeType !== CalendarView.List) {
      controller.changeView(CalendarView.List);
    } else if (
      currentView === "week" &&
      activeType !== CalendarView.Week &&
      activeType !== CalendarView.Day
    ) {
      controller.changeView(isNarrow ? CalendarView.Day : CalendarView.Week);
    }
  }, [currentView, controller, isNarrow]);

  const events = useMemo(
    () =>
      shifts.map((shift) => ({
        id: shift.id,
        title: shift.className,
        start: shift.startAt.toString(),
        end: shift.endAt.toString(),
      })),
    [shifts],
  );

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      openAsideFor(info.event.id);
      if (info.event.startStr.includes("T")) {
        const eventDate = Temporal.Instant.from(info.event.startStr)
          .toZonedDateTimeISO(Temporal.Now.timeZoneId())
          .toPlainDate();
        controller.gotoDate(eventDate.toString());
      }
    },
    [openAsideFor, controller],
  );

  const handleDatesSet = useCallback(
    (info: DatesSetInfo) => {
      const start = Temporal.Instant.from(info.startStr);
      const end = Temporal.Instant.from(info.endStr).subtract({
        milliseconds: 1,
      });
      setDateRange({ start, end });
    },
    [setDateRange],
  );

  return (
    <FullCalendar
      plugins={SCHEDULE_PLUGINS}
      initialView={initialView}
      initialDate={initialDate}
      events={events}
      eventClick={handleEventClick}
      datesSet={handleDatesSet}
    />
  );
}
