"use client";

import {
  parseScheduleDate,
  type ScheduleLayout,
  type SchedulePeriod,
} from "@/lib/schedule-navigation";
import { Temporal } from "@/lib/temporal";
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
  const [today] = useState(() => Temporal.Now.plainDateISO());
  const selectedDate = params.date ?? today;
  const [dateSelectionId, setDateSelectionId] = useState(0);
  const [passiveScrollDate, setPassiveScrollDate] = useState<string | null>(
    null,
  );
  const selectDate = useCallback(
    (date: Temporal.PlainDate) => {
      setPassiveScrollDate(null);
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
      // Read the latest URL selection without changing the calendar callback.
      void setParams(
        (prev) => ((prev.date ?? today).equals(date) ? {} : { date }),
        { history },
      );
    },
    [today, setParams],
  );
  const setPeriod = useCallback(
    (period: SchedulePeriod) => setParams({ period }),
    [setParams],
  );
  const setLayout = useCallback(
    (view: ScheduleLayout) => setParams({ view }),
    [setParams],
  );
  const showCalendarDay = useCallback(
    () => setParams({ view: "calendar", period: "day" }),
    [setParams],
  );

  return useMemo(
    () => ({
      layout: params.view,
      period: params.period,
      selectedDate,
      dateSelectionId,
      passiveScrollDate,
      selectDate,
      syncCalendarDate,
      setPeriod,
      setLayout,
      showCalendarDay,
    }),
    [
      params.view,
      params.period,
      selectedDate,
      dateSelectionId,
      passiveScrollDate,
      selectDate,
      syncCalendarDate,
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
