"use client";

import {
  parseScheduleDate,
  type ScheduleLayout,
  type SchedulePeriod,
} from "@/lib/schedule-navigation";
import {
  currentScheduleWindow,
  DAYS_PER_WEEK,
  getWeekDayCount,
  getWindowStart,
  isInWindow,
  resizeScheduleWindow,
  selectWindowDate,
  type ScheduleWindowState,
} from "@/lib/schedule-window";
import { Temporal } from "@/lib/temporal";
import { FIRST_DAY_OF_WEEK } from "@/components/fullcalendar";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { createParser, parseAsStringEnum, useQueryStates } from "nuqs";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";

export type { ScheduleLayout, SchedulePeriod };

const navigationParsers = {
  view: parseAsStringEnum<ScheduleLayout>(["calendar", "list"]).withDefault(
    "list",
  ),
  period: parseAsStringEnum<SchedulePeriod>([
    "day",
    "week",
    "month",
  ]).withDefault("week"),
  date: createParser({
    parse: parseScheduleDate,
    serialize: (date) => date.toString(),
    eq: (a, b) => a.equals(b),
  }).withOptions({ history: "push" }),
};

function useNavigationState() {
  // Own URL state above shift queries so controls and calendar share one selection.
  const [params, setParams] = useQueryStates(navigationParsers);
  const timeZone = useDisplayTimeZone();
  const [openedAt] = useState(() => Temporal.Now.instant());
  const today = useMemo(
    () => openedAt.toZonedDateTimeISO(timeZone).toPlainDate(),
    [openedAt, timeZone],
  );
  const selectedDate = params.date ?? today;
  const [dateSelectionId, setDateSelectionId] = useState(0);
  const [passiveScrollDate, setPassiveScrollDate] = useState<string | null>(
    null,
  );
  const [windowState, setWindowState] = useState<ScheduleWindowState>({
    dayCount: null,
    window: null,
  });
  const dayCount = windowState.dayCount ?? DAYS_PER_WEEK;
  const scheduleWindow = currentScheduleWindow(windowState, selectedDate);
  const windowStart = getWindowStart(
    scheduleWindow,
    dayCount,
    FIRST_DAY_OF_WEEK,
  );
  const focusDate = scheduleWindow.focus;
  // The list always shows a month.
  const displayedPeriod = params.view === "list" ? "month" : params.period;
  const isWeek = displayedPeriod === "week";

  const selectDate = useCallback(
    (date: Temporal.PlainDate) => {
      setPassiveScrollDate(null);
      setWindowState((prev) => ({ ...prev, window: null }));
      void setParams({ date });
      setDateSelectionId((id) => id + 1);
    },
    [setParams],
  );
  const syncCalendarDate = useCallback(
    (
      date: Temporal.PlainDate,
      {
        history,
        scroll = true,
      }: { history?: "push" | "replace"; scroll?: boolean } = {},
    ) => {
      setPassiveScrollDate(scroll ? null : date.toString());
      setWindowState((prev) => selectWindowDate(prev, date));
      // Read the latest URL selection without changing the calendar callback.
      void setParams(
        (prev) => ((prev.date ?? today).equals(date) ? {} : { date }),
        { history },
      );
    },
    [today, setParams],
  );
  const setGridWidth = useCallback(
    (width: number) => {
      setWindowState((prev) =>
        resizeScheduleWindow(
          prev,
          selectedDate,
          getWeekDayCount(width),
          FIRST_DAY_OF_WEEK,
        ),
      );
    },
    [selectedDate],
  );
  /** Brings a date into view, moving the week only when it is off screen. */
  const revealDate = useCallback(
    (date: Temporal.PlainDate) => {
      if (!isWeek || !isInWindow(windowStart, dayCount, date)) {
        syncCalendarDate(date, { history: "replace" });
        return;
      }
      setWindowState((prev) => ({
        ...prev,
        window: { ...currentScheduleWindow(prev, selectedDate), focus: date },
      }));
    },
    [isWeek, windowStart, dayCount, selectedDate, syncCalendarDate],
  );
  const moveWindow = useCallback(
    (days: number, options?: { history: "replace" }) => {
      const start = windowStart.add({ days });
      setWindowState((prev) => ({
        ...prev,
        window: { date: start, start, focus: start, home: null },
      }));
      syncCalendarDate(start, options);
    },
    [windowStart, syncCalendarDate],
  );
  /** Moves by everything visible: a day, the week's columns, or a month. */
  const stepPage = useCallback(
    (direction: -1 | 1) => {
      if (isWeek) {
        moveWindow(direction * dayCount);
      } else if (displayedPeriod === "day") {
        syncCalendarDate(selectedDate.add({ days: direction }));
      } else {
        syncCalendarDate(
          selectedDate.with({ day: 1 }).add({ months: direction }),
        );
      }
    },
    [
      isWeek,
      moveWindow,
      dayCount,
      displayedPeriod,
      selectedDate,
      syncCalendarDate,
    ],
  );
  /** Follows a drag; Back skips these rather than undoing every swipe. */
  const shiftDays = useCallback(
    (days: number) => {
      if (isWeek) moveWindow(days, { history: "replace" });
      else syncCalendarDate(selectedDate.add({ days }), { history: "replace" });
    },
    [isWeek, moveWindow, selectedDate, syncCalendarDate],
  );
  // Switching views follows the shift clicked in the week, if there is one.
  const switchView = useCallback(
    (change: { period: SchedulePeriod } | { view: ScheduleLayout }) => {
      syncCalendarDate(focusDate, { history: "replace" });
      void setParams(change);
    },
    [focusDate, syncCalendarDate, setParams],
  );
  const setPeriod = useCallback(
    (period: SchedulePeriod) => switchView({ period }),
    [switchView],
  );
  const setLayout = useCallback(
    (view: ScheduleLayout) => switchView({ view }),
    [switchView],
  );
  const showCalendarDay = useCallback(
    () => setParams({ view: "calendar", period: "day" }),
    [setParams],
  );

  return useMemo(
    () => ({
      layout: params.view,
      period: params.period,
      hasExplicitDate: params.date !== null,
      displayedPeriod,
      selectedDate,
      windowStart,
      focusDate,
      dayCount,
      dateSelectionId,
      passiveScrollDate,
      selectDate,
      syncCalendarDate,
      revealDate,
      setGridWidth,
      stepPage,
      shiftDays,
      setPeriod,
      setLayout,
      showCalendarDay,
    }),
    [
      params.view,
      params.period,
      params.date,
      displayedPeriod,
      selectedDate,
      windowStart,
      focusDate,
      dayCount,
      dateSelectionId,
      passiveScrollDate,
      selectDate,
      syncCalendarDate,
      revealDate,
      setGridWidth,
      stepPage,
      shiftDays,
      setPeriod,
      setLayout,
      showCalendarDay,
    ],
  );
}

const ScheduleNavigationContext = createContext<ReturnType<
  typeof useNavigationState
> | null>(null);

export function ScheduleNavigationProvider({ children }: PropsWithChildren) {
  const value = useNavigationState();
  return (
    <ScheduleNavigationContext.Provider value={value}>
      {children}
    </ScheduleNavigationContext.Provider>
  );
}

export function useScheduleNavigation() {
  const context = useContext(ScheduleNavigationContext);
  if (!context)
    throw new Error(
      "useScheduleNavigation must be used within ScheduleNavigationProvider",
    );
  return context;
}
