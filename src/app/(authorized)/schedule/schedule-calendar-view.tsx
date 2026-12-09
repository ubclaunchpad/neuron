"use client";

import {
  CalendarView,
  FullCalendar,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { Temporal } from "@/lib/temporal";
import { scheduleScrollTime } from "@/lib/schedule-navigation";
import type {
  CalendarApi,
  DateClickInfo,
  DatesSetInfo,
  EventClickInfo,
  MoreLinkHandler,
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
  const {
    calendarShifts,
    openAsideFor,
    selectedShiftId,
    selectedShiftStartAt,
    isLoadingSelectedShift,
  } = useSchedulePage();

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

  // null defers the first position until the selected class is known.
  // An undefined value keeps the calendar's 8 AM default.
  const initialScrollTime = selectedShiftStartAt
    ? scheduleScrollTime(
        selectedShiftStartAt
          .toZonedDateTimeISO(Temporal.Now.timeZoneId())
          .toPlainTime(),
      )
    : isLoadingSelectedShift
      ? null
      : undefined;

  // The list reads shifts from context; unused event options would remount it
  // whenever data loads or refreshes.
  const events = useMemo(
    () =>
      layout === "list"
        ? undefined
        : calendarShifts.map((shift) => ({
            id: shift.id,
            title: shift.className,
            start: shift.startAt.toString(),
            end: shift.endAt.toString(),
          })),
    [layout, calendarShifts],
  );

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      openAsideFor(info.event.id);
      if (info.event.startStr.includes("T")) {
        const eventDate = Temporal.Instant.from(info.event.startStr)
          .toZonedDateTimeISO(Temporal.Now.timeZoneId())
          .toPlainDate();
        selectDate(eventDate);
      }
    },
    [openAsideFor, selectDate],
  );

  const handleDatesSet = useCallback(
    (info: DatesSetInfo) => {
      syncCalendarDate(
        Temporal.PlainDate.from(
          info.view.calendar.formatIso(info.view.calendar.getDate(), true),
        ),
      );
    },
    [syncCalendarDate],
  );

  const openCalendarDay = useCallback(
    (date: string) => {
      selectDate(Temporal.PlainDate.from(date));
      void showCalendarDay();
    },
    [selectDate, showCalendarDay],
  );
  // FullCalendar rebuilds custom view components when options change. Keep
  // these callbacks stable so list scroll state survives unrelated renders.
  const handleDateClick = useCallback(
    (info: DateClickInfo) => {
      if (info.view.type === CalendarView.Month) openCalendarDay(info.dateStr);
    },
    [openCalendarDay],
  );
  const handleNavLinkDayClick = useCallback(
    function (this: CalendarApi, date: Date) {
      openCalendarDay(this.formatIso(date, true));
    },
    [openCalendarDay],
  );
  const handleMoreLinkClick = useCallback<MoreLinkHandler>(
    (info) => openCalendarDay(info.view.calendar.formatIso(info.date, true)),
    [openCalendarDay],
  );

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
      selectedEventId={selectedShiftId}
      initialScrollTime={initialScrollTime}
      events={events}
      eventClick={handleEventClick}
      datesSet={handleDatesSet}
      dateClick={handleDateClick}
      navLinkDayClick={handleNavLinkDayClick}
      moreLinkClick={handleMoreLinkClick}
    />
  );
}
