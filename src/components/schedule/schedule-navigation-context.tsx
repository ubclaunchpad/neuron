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
  // The compiler leaves this uncached, since hooks run between here and its
  // uses. A new date each render would invalidate everything that depends on it.
  const today = useMemo(
    () => openedAt.toZonedDateTimeISO(timeZone).toPlainDate(),
    [openedAt, timeZone],
  );
  const selectedDate = params.date ?? today;
  const [dateSelectionId, setDateSelectionId] = useState(0);
  const [passiveScrollDate, setPassiveScrollDate] = useState<string | null>(
    null,
  );
  // The visible days can move without changing the focused one, so count moves.
  const [moveId, setMoveId] = useState(0);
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
  // The list always shows a month.
  const displayedPeriod = params.view === "list" ? "month" : params.period;
  const isWeek = displayedPeriod === "week";
  // Only the week can focus a day other than the selected one.
  const focusDate = isWeek ? scheduleWindow.focus : selectedDate;

  const selectDate = (date: Temporal.PlainDate) => {
    setPassiveScrollDate(null);
    setWindowState((prev) => ({ ...prev, window: null }));
    void setParams({ date });
    setDateSelectionId((id) => id + 1);
    setMoveId((id) => id + 1);
  };
  const syncCalendarDate = (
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
  };
  const setGridWidth = (width: number) => {
    setWindowState((prev) =>
      resizeScheduleWindow(
        prev,
        selectedDate,
        getWeekDayCount(width),
        FIRST_DAY_OF_WEEK,
      ),
    );
  };
  /** Brings a date into view, moving the week only when it is off screen. */
  const revealDate = (date: Temporal.PlainDate) => {
    if (!isWeek || !isInWindow(windowStart, dayCount, date)) {
      syncCalendarDate(date, { history: "replace" });
      return;
    }
    setWindowState((prev) => ({
      ...prev,
      window: { ...currentScheduleWindow(prev, selectedDate), focus: date },
    }));
  };
  const moveWindow = (days: number, options?: { history: "replace" }) => {
    const start = windowStart.add({ days });
    setPassiveScrollDate(null);
    setWindowState((prev) => ({
      ...prev,
      window: { date: start, start, focus: start, home: null },
    }));
    // Write the date even if it is today. Without one, the calendar counts
    // as unmoved and a shift link can move it.
    void setParams({ date: start }, options);
  };
  /** Moves by everything visible: a day, the week's columns, or a month. */
  const stepPage = (direction: -1 | 1) => {
    setMoveId((id) => id + 1);
    if (isWeek) {
      moveWindow(direction * dayCount);
    } else if (displayedPeriod === "day") {
      syncCalendarDate(selectedDate.add({ days: direction }));
    } else {
      syncCalendarDate(
        selectedDate.with({ day: 1 }).add({ months: direction }),
      );
    }
  };
  /** Follows a drag; Back skips these rather than undoing every swipe. */
  const shiftDays = (days: number) => {
    setMoveId((id) => id + 1);
    if (isWeek) moveWindow(days, { history: "replace" });
    else syncCalendarDate(selectedDate.add({ days }), { history: "replace" });
  };
  // Switching views follows the shift clicked in the week, if there is one.
  const switchView = (
    change: { period: SchedulePeriod } | { view: ScheduleLayout },
  ) => {
    syncCalendarDate(focusDate, { history: "replace" });
    void setParams(change);
  };
  const setPeriod = (period: SchedulePeriod) => switchView({ period });
  const setLayout = (view: ScheduleLayout) => switchView({ view });
  const showCalendarDay = () => setParams({ view: "calendar", period: "day" });

  return {
    layout: params.view,
    period: params.period,
    hasExplicitDate: params.date !== null,
    displayedPeriod,
    selectedDate,
    windowStart,
    focusDate,
    moveId,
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
  };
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
