"use client";

import { useFullCalendarContext } from "@/components/fullcalendar";
import { Temporal } from "@/lib/temporal";
import type { ListShift } from "@/models/shift";
import { clientApi } from "@/trpc/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { useShiftRange } from "./hooks/use-shift-range";
import { useScheduleNavigation } from "./schedule-navigation-context";

export type ShiftDateRange = {
  start: Temporal.Instant;
  end: Temporal.Instant;
};

type SchedulePageContextValue = {
  selectedDate: Temporal.PlainDate;
  dateSelectionId: number;
  selectDate: (date: Temporal.PlainDate) => void;
  syncCalendarDate: (date: Temporal.PlainDate) => void;
  dateRange: ShiftDateRange | null;
  isShiftsReady: boolean;
  selectedShiftId: string | null;
  openAsideFor: (shiftId: string) => void;
  closeAside: () => void;
  shifts: ListShift[];
  calendarShifts: ListShift[];
  isLoadingShifts: boolean;
  setDateRange: (range: ShiftDateRange) => void;
};

export const SchedulePageContext =
  createContext<SchedulePageContextValue | null>(null);

export function useSchedulePage() {
  const ctx = useContext(SchedulePageContext);
  if (!ctx) {
    throw new Error("useSchedulePage must be used within SchedulePageProvider");
  }
  return ctx;
}

type SchedulePageProviderProps = PropsWithChildren<{
  shiftId: string | null;
  setShiftId: (id: string | null) => Promise<URLSearchParams>;
}>;

export function SchedulePageProvider({
  shiftId,
  setShiftId,
  children,
}: SchedulePageProviderProps) {
  const { controller } = useFullCalendarContext();
  const { selectedDate, dateSelectionId, selectDate, syncCalendarDate } =
    useScheduleNavigation();
  const [fallbackInstant] = useState(() => Temporal.Now.instant());
  const [dateRange, setDateRangeState] = useState<ShiftDateRange | null>(null);

  const setDateRange = useCallback((next: ShiftDateRange) => {
    setDateRangeState((prev) => {
      if (prev && prev.start.equals(next.start) && prev.end.equals(next.end)) {
        return prev;
      }
      return next;
    });
  }, []);

  const { shifts, monthShifts, query } = useShiftRange({
    start: dateRange?.start ?? fallbackInstant,
    end: dateRange?.end ?? fallbackInstant,
    enabled: dateRange !== null,
  });

  // When a shiftId is present (e.g. from URL), fetch the shift and navigate
  // to its date so the list/calendar shows the correct month/week.
  const { data: shiftData } = clientApi.shift.byId.useQuery(
    { shiftId: shiftId ?? "" },
    { enabled: !!shiftId },
  );

  const lastNavigatedShiftIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!shiftId) {
      lastNavigatedShiftIdRef.current = null;
      return;
    }
    if (!shiftData?.startAt || lastNavigatedShiftIdRef.current === shiftId) {
      return;
    }
    lastNavigatedShiftIdRef.current = shiftId;
    const shiftDate = shiftData.startAt
      .toZonedDateTimeISO(Temporal.Now.timeZoneId())
      .toPlainDate();
    syncCalendarDate(shiftDate);
    controller.gotoDate(shiftDate.toString());
  }, [shiftId, shiftData?.startAt, controller, syncCalendarDate]);

  const openAsideFor = useCallback(
    (id: string) => {
      void setShiftId(id);
    },
    [setShiftId],
  );

  const closeAside = useCallback(() => {
    void setShiftId(null);
  }, [setShiftId]);

  const isLoadingShifts = dateRange === null || query.isLoading;
  const isShiftsReady = dateRange !== null && query.isSuccess;

  const value = useMemo(
    () => ({
      selectedDate,
      dateSelectionId,
      selectDate,
      syncCalendarDate,
      dateRange,
      isShiftsReady,
      selectedShiftId: shiftId,
      openAsideFor,
      closeAside,
      shifts,
      calendarShifts: monthShifts,
      isLoadingShifts,
      setDateRange,
    }),
    [
      selectedDate,
      dateSelectionId,
      selectDate,
      syncCalendarDate,
      dateRange,
      isShiftsReady,
      shiftId,
      openAsideFor,
      closeAside,
      shifts,
      monthShifts,
      isLoadingShifts,
      setDateRange,
    ],
  );

  return (
    <SchedulePageContext.Provider value={value}>
      {children}
    </SchedulePageContext.Provider>
  );
}
