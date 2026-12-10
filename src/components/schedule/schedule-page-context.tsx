"use client";

import {
  FIRST_DAY_OF_WEEK,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import {
  getDisplayedSchedulePeriod,
  getScheduleDateRange,
} from "@/lib/schedule-navigation";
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
  type PropsWithChildren,
} from "react";
import { useShiftRange } from "./hooks/use-shift-range";
import { useScheduleNavigation } from "./schedule-navigation-context";

export type ShiftDateRange = {
  start: Temporal.Instant;
  end: Temporal.Instant;
};

type SchedulePageContextValue = {
  dateRange: ShiftDateRange;
  isShiftsReady: boolean;
  isLoadingShifts: boolean;
  shifts: ListShift[];
  calendarShifts: ListShift[];
  selectedShiftId: string | null;
  selectedShiftStartAt: Temporal.Instant | null;
  isLoadingSelectedShift: boolean;
  openAsideFor: (shiftId: string) => void;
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
  const { isNarrow } = useFullCalendarContext();
  const { layout, period, selectedDate, syncCalendarDate } =
    useScheduleNavigation();
  const dateRange = useMemo(
    () =>
      getScheduleDateRange(
        selectedDate,
        getDisplayedSchedulePeriod(layout, period, isNarrow),
        {
          firstDay: FIRST_DAY_OF_WEEK,
          monthGrid: layout === "calendar" && period === "month",
        },
      ),
    [selectedDate, layout, period, isNarrow],
  );

  const { shifts, monthShifts, query } = useShiftRange({
    start: dateRange.start,
    end: dateRange.end,
  });

  // When a shiftId is present (e.g. from URL), fetch the shift and navigate
  // to its date so the list/calendar shows the correct month/week.
  const { data: shiftData, isPending: isSelectedShiftPending } =
    clientApi.shift.byId.useQuery(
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
    // Resolving a link is not a navigation step, so Back leaves the page.
    // The calendar follows the selected date on its own.
    syncCalendarDate(shiftDate, { history: "replace" });
  }, [shiftId, shiftData?.startAt, syncCalendarDate]);

  const openAsideFor = useCallback(
    (id: string) => {
      // An item already in view needs only the aside. Reserve date navigation
      // for shift links opened from elsewhere or entered in the URL.
      lastNavigatedShiftIdRef.current = id;
      void setShiftId(id);
    },
    [setShiftId],
  );

  const isLoadingShifts = query.isLoading;
  const isShiftsReady = query.isSuccess;
  const selectedShiftStartAt =
    monthShifts.find((shift) => shift.id === shiftId)?.startAt ??
    shiftData?.startAt ??
    null;
  const isLoadingSelectedShift = !!shiftId && isSelectedShiftPending;

  const value = useMemo(
    () => ({
      dateRange,
      isShiftsReady,
      isLoadingShifts,
      shifts,
      calendarShifts: monthShifts,
      selectedShiftId: shiftId,
      selectedShiftStartAt,
      isLoadingSelectedShift,
      openAsideFor,
    }),
    [
      dateRange,
      isShiftsReady,
      isLoadingShifts,
      shifts,
      monthShifts,
      shiftId,
      selectedShiftStartAt,
      isLoadingSelectedShift,
      openAsideFor,
    ],
  );

  return (
    <SchedulePageContext.Provider value={value}>
      {children}
    </SchedulePageContext.Provider>
  );
}
