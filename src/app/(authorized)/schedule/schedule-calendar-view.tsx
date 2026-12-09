"use client";

import {
  CalendarView,
  FullCalendar,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { Temporal } from "@/lib/temporal";
import type {
  DatesSetInfo,
  EventClickInfo,
  PluginInput,
} from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/react/interaction";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { scheduleListPlugin } from "./schedule-list-view";

const SCHEDULE_PLUGINS: PluginInput[] = [scheduleListPlugin, interactionPlugin];

export function ScheduleCalendarView() {
  const { controller, isNarrow, viewType } = useFullCalendarContext();
  const {
    layout,
    period,
    showCalendarDay,
    selectedDate,
    selectDate,
    syncCalendarDate,
  } = useScheduleNavigation();
  const { calendarShifts, openAsideFor, setDateRange } = useSchedulePage();

  const selectedView =
    layout === "list"
      ? CalendarView.List
      : {
          day: CalendarView.Day,
          week: isNarrow ? CalendarView.Day : CalendarView.Week,
          month: CalendarView.Month,
        }[period];
  const [initialView] = useState(selectedView);
  const [initialDate] = useState(() => selectedDate.toString());

  useLayoutEffect(() => {
    const view = controller.view;
    if (!view) return;
    if (view.type !== selectedView) {
      view.calendar.changeView(selectedView, selectedDate.toString());
      return;
    }
    const currentDate = view.calendar.formatIso(view.calendar.getDate(), true);
    if (currentDate !== selectedDate.toString()) {
      controller.gotoDate(selectedDate.toString());
    }
  }, [selectedDate, selectedView, controller, viewType]);

  const events = useMemo(
    () =>
      calendarShifts.map((shift) => ({
        id: shift.id,
        title: shift.className,
        start: shift.startAt.toString(),
        end: shift.endAt.toString(),
      })),
    [calendarShifts],
  );

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      openAsideFor(info.event.id);
      if (info.event.startStr.includes("T")) {
        const eventDate = Temporal.Instant.from(info.event.startStr)
          .toZonedDateTimeISO(Temporal.Now.timeZoneId())
          .toPlainDate();
        selectDate(eventDate);
        controller.gotoDate(eventDate.toString());
      }
    },
    [openAsideFor, controller, selectDate],
  );

  const handleDatesSet = useCallback(
    (info: DatesSetInfo) => {
      syncCalendarDate(
        Temporal.PlainDate.from(
          info.view.calendar.formatIso(info.view.calendar.getDate(), true),
        ),
      );
      const start = Temporal.Instant.from(info.startStr);
      const end = Temporal.Instant.from(info.endStr).subtract({
        milliseconds: 1,
      });
      setDateRange({ start, end });
    },
    [setDateRange, syncCalendarDate],
  );

  const openCalendarDay = (date: string) => {
    selectDate(Temporal.PlainDate.from(date));
    controller.gotoDate(date);
    void showCalendarDay();
  };

  return (
    <FullCalendar
      className={
        layout === "calendar" && period === "week" && isNarrow
          ? "calendar-week-as-day"
          : undefined
      }
      plugins={SCHEDULE_PLUGINS}
      initialView={initialView}
      initialDate={initialDate}
      events={events}
      eventClick={handleEventClick}
      datesSet={handleDatesSet}
      dateClick={(info) => {
        if (info.view.type === CalendarView.Month) {
          openCalendarDay(info.dateStr);
        }
      }}
      navLinkDayClick={function (date) {
        openCalendarDay(this.formatIso(date, true));
      }}
      moreLinkClick={(info) => {
        openCalendarDay(info.view.calendar.formatIso(info.date, true));
      }}
    />
  );
}
