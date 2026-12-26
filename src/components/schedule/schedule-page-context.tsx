"use client";

import { FIRST_DAY_OF_WEEK } from "@/components/fullcalendar";
import { getScheduleDateRange } from "@/lib/schedule-navigation";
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
  openAsideFor: (shiftId: string, options?: { followDate?: boolean }) => void;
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
  const {
    layout,
    displayedPeriod,
    selectedDate,
    windowStart,
    dayCount,
    revealDate,
  } = useScheduleNavigation();
  const dateRange = useMemo(
    () =>
      getScheduleDateRange(
        displayedPeriod === "week" ? windowStart : selectedDate,
        displayedPeriod,
        {
          dayCount,
          firstDay: FIRST_DAY_OF_WEEK,
          monthGrid: layout === "calendar",
        },
      ),
    [selectedDate, windowStart, dayCount, layout, displayedPeriod],
  );

  const { shifts, monthShifts, query } = useShiftRange({
    start: dateRange.start,
    end: dateRange.end,
    // The calendar keeps a screen of days on each side to drag in.
    overscanDays: { day: 1, week: dayCount, month: 0 }[displayedPeriod],
  });

  // When a shiftId is present (e.g. from URL), fetch the shift and navigate
  // to its date so the list/calendar shows the correct month/week.
  const { data: shiftData, isPending: isSelectedShiftPending } =
    clientApi.shift.byId.useQuery(
      { shiftId: shiftId ?? "" },
      { enabled: !!shiftId, meta: { suppressToast: true } },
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
    revealDate(shiftDate);
  }, [shiftId, shiftData?.startAt, revealDate]);

  const openAsideFor = useCallback(
    (id: string, { followDate = false } = {}) => {
      lastNavigatedShiftIdRef.current = followDate ? null : id;
      void setShiftId(id);
    },
    [setShiftId],
  );

  // The previous month's shifts stand in while another month loads.
  const isLoadingShifts = query.isLoading || query.isPlaceholderData;
  const isShiftsReady = query.isSuccess && !query.isPlaceholderData;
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
