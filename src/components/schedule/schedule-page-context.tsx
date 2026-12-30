"use client";

import { FIRST_DAY_OF_WEEK } from "@/components/fullcalendar";
import {
  getScheduleDateRange,
  shouldFollowShiftDate,
  type ShiftSelection,
} from "@/lib/schedule-navigation";
import type { Temporal } from "@/lib/temporal";
import type { ListShift } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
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
  const timeZone = useDisplayTimeZone();
  const {
    layout,
    displayedPeriod,
    hasExplicitDate,
    selectedDate,
    windowStart,
    focusDate,
    moveId,
    dayCount,
    revealDate,
  } = useScheduleNavigation();
  const dateRange = useMemo(
    () =>
      getScheduleDateRange(
        displayedPeriod === "week" ? windowStart : selectedDate,
        displayedPeriod,
        {
          timeZone,
          dayCount,
          firstDay: FIRST_DAY_OF_WEEK,
          monthGrid: layout === "calendar",
        },
      ),
    [selectedDate, windowStart, dayCount, layout, displayedPeriod, timeZone],
  );

  const { shifts, monthShifts, query } = useShiftRange({
    start: dateRange.start,
    end: dateRange.end,
    // The calendar keeps a screen of days on each side to drag in.
    overscanDays: { day: 1, week: dayCount, month: 0 }[displayedPeriod],
  });

  const { data: shiftData, isPending: isSelectedShiftPending } =
    clientApi.shift.byId.useQuery(
      { shiftId: shiftId ?? "" },
      { enabled: !!shiftId, meta: { suppressToast: true } },
    );

  const selection = useRef<ShiftSelection | null>(null);

  useEffect(() => {
    if (!shiftId) {
      selection.current = null;
      return;
    }
    if (shiftData?.id !== shiftId) return;
    const { startAt } = shiftData;
    const shouldFollow = shouldFollowShiftDate({
      shift: { id: shiftId, startAt },
      selection: selection.current,
      timeZone,
      focusDate,
      moveId,
      hasExplicitDate,
    });
    const shiftDate = startAt.toZonedDateTimeISO(timeZone).toPlainDate();
    selection.current = {
      id: shiftId,
      state: "settled",
      timeZone,
      // Where the calendar is headed, in case the zone changes on the way.
      focusDate: shouldFollow ? shiftDate : focusDate,
      hasExplicitDate,
    };
    // Resolving a link is not a navigation step, so Back leaves the page.
    if (shouldFollow) revealDate(shiftDate);
  }, [
    shiftId,
    shiftData,
    timeZone,
    focusDate,
    moveId,
    hasExplicitDate,
    revealDate,
  ]);

  const openAsideFor = useCallback(
    (id: string, { followDate = false } = {}) => {
      selection.current = followDate
        ? { id, state: "requested", focusDate, moveId }
        : { id, state: "settled", timeZone, focusDate, hasExplicitDate };
      void setShiftId(id);
    },
    [setShiftId, focusDate, moveId, timeZone, hasExplicitDate],
  );

  // The previous month's shifts stand in while another month loads.
  const isLoadingShifts = query.isLoading || query.isPlaceholderData;
  const isShiftsReady = query.isSuccess && !query.isPlaceholderData;
  // An off-screen selection must not set the initial hour of a dated grid.
  const selectedShiftStartAt =
    shifts.find((shift) => shift.id === shiftId)?.startAt ??
    (hasExplicitDate ? null : (shiftData?.startAt ?? null));
  const isLoadingSelectedShift =
    !!shiftId && (hasExplicitDate ? isLoadingShifts : isSelectedShiftPending);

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
