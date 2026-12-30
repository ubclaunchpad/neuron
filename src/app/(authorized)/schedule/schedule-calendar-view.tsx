"use client";

import {
  CalendarView,
  FullCalendar,
  toPlainDate,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import { useScheduleNavigation } from "@/components/schedule/schedule-navigation-context";
import { useSchedulePage } from "@/components/schedule/schedule-page-context";
import { ShiftPreview } from "@/components/schedule/shift-preview";
import type { Temporal } from "@/lib/temporal";
import { scheduleScrollTime } from "@/lib/schedule-navigation";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import type {
  CalendarApi,
  DateClickInfo,
  EventClickInfo,
  MoreLinkHandler,
  PluginInput,
} from "@fullcalendar/react";
import interactionPlugin from "@fullcalendar/react/interaction";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { scheduleListPlugin } from "./schedule-list-view";

const SCHEDULE_PLUGINS: PluginInput[] = [scheduleListPlugin, interactionPlugin];

const PERIOD_VIEWS = {
  day: CalendarView.Day,
  week: CalendarView.Week,
  month: CalendarView.Month,
} as const;

export function ScheduleCalendarView() {
  const { controller, viewType } = useFullCalendarContext();
  const {
    layout,
    period,
    showCalendarDay,
    selectedDate,
    windowStart,
    dayCount,
    selectDate,
    revealDate,
    setGridWidth,
    shiftDays,
  } = useScheduleNavigation();
  const {
    calendarShifts,
    openAsideFor,
    selectedShiftId,
    selectedShiftStartAt,
    isLoadingSelectedShift,
  } = useSchedulePage();

  const timeZone = useDisplayTimeZone();
  const selectedView =
    layout === "list" ? CalendarView.List : PERIOD_VIEWS[period];
  const viewDate =
    selectedView === CalendarView.Week ? windowStart : selectedDate;
  // Only the week follows resizes: new view options remount the others.
  const [weekDayCount, setWeekDayCount] = useState(dayCount);
  if (selectedView === CalendarView.Week && weekDayCount !== dayCount) {
    setWeekDayCount(dayCount);
  }
  // FullCalendar loops re-rendering its now indicator when `timeZone` changes
  // on a mounted calendar, so a new zone gets a new calendar. That happens
  // after hydration on a first visit, and when someone picks a zone.
  const [initial, setInitial] = useState(() => ({
    timeZone,
    view: selectedView,
    date: viewDate.toString(),
  }));
  if (initial.timeZone !== timeZone) {
    setInitial({ timeZone, view: selectedView, date: viewDate.toString() });
  }

  // Navigation state owns the visible dates; the calendar only follows.
  useLayoutEffect(() => {
    const view = controller.view;
    if (!view) return;
    if (view.type !== selectedView) {
      view.calendar.changeView(selectedView, viewDate.toString());
      return;
    }
    if (!toPlainDate(view.calendar, view.calendar.getDate()).equals(viewDate)) {
      controller.gotoDate(viewDate.toString());
    }
  }, [viewDate, selectedView, controller, viewType]);

  // null defers the first position until the selected class is known.
  // An undefined value keeps the calendar's 8 AM default.
  const initialScrollTime = selectedShiftStartAt
    ? scheduleScrollTime(
        selectedShiftStartAt.toZonedDateTimeISO(timeZone).toPlainTime(),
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

  // Reads the loaded shifts, so a preview never waits on a request.
  const renderShiftPreview = useCallback(
    (shiftId: string) => {
      const shift = calendarShifts.find(({ id }) => id === shiftId);
      return shift ? <ShiftPreview shift={shift} /> : null;
    },
    [calendarShifts],
  );

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      openAsideFor(info.event.id);
      const { start, allDay } = info.event;
      if (start && !allDay) revealDate(toPlainDate(info.view.calendar, start));
    },
    [openAsideFor, revealDate],
  );

  const openCalendarDay = useCallback(
    (date: Temporal.PlainDate) => {
      selectDate(date);
      void showCalendarDay();
    },
    [selectDate, showCalendarDay],
  );
  // FullCalendar rebuilds custom view components when options change. Keep
  // these callbacks stable so list scroll state survives unrelated renders.
  const handleDateClick = useCallback(
    (info: DateClickInfo) => {
      if (info.view.type === CalendarView.Month)
        openCalendarDay(toPlainDate(info.view.calendar, info.date));
    },
    [openCalendarDay],
  );
  const handleNavLinkDayClick = useCallback(
    function (this: CalendarApi, date: Date) {
      openCalendarDay(toPlainDate(this, date));
    },
    [openCalendarDay],
  );
  const handleMoreLinkClick = useCallback<MoreLinkHandler>(
    (info) => {
      openCalendarDay(toPlainDate(info.view.calendar, info.date));
      // Any other return value opens FullCalendar's popover first.
      return CalendarView.Day;
    },
    [openCalendarDay],
  );

  return (
    <FullCalendar
      dayCount={weekDayCount}
      onGridWidthChange={setGridWidth}
      onDayShift={shiftDays}
      plugins={SCHEDULE_PLUGINS}
      key={initial.timeZone}
      initialView={initial.view}
      initialDate={initial.date}
      timeZone={initial.timeZone}
      selectedEventId={selectedShiftId}
      initialScrollTime={initialScrollTime}
      events={events}
      // The list handles clicks itself; changing eventClick on date/size
      // updates would rebuild the custom list view and lose its scroll position.
      eventClick={layout === "list" ? undefined : handleEventClick}
      dateClick={handleDateClick}
      navLinkDayClick={handleNavLinkDayClick}
      moreLinkClick={handleMoreLinkClick}
      renderEventPreview={layout === "list" ? undefined : renderShiftPreview}
    />
  );
}
