"use client";

import { offsetShiftMonth, shiftMonthsInRange } from "@/lib/shift-months";
import { Temporal } from "@/lib/temporal";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import type { ListShift } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";

/** The schedule's month cache: a plain query built from shift.list, outside tRPC. */
export const SHIFT_RANGE_KEY = "shift-range";

type UseShiftRangeOptions = {
  start: Temporal.Instant;
  end: Temporal.Instant;
  /**
   * Also load months this many days outside the range, without holding up
   * the range's own shifts.
   */
  overscanDays?: number;
  userId?: string;
  courseId?: string;
  scheduleId?: string;
  enabled?: boolean;
};

// Spare days are calendar days on screen, so they extend the range in the
// display time zone before the range is mapped to shift months.
const addDays = (instant: Temporal.Instant, days: number, timeZone: string) =>
  instant.toZonedDateTimeISO(timeZone).add({ days }).toInstant();

// 5 min: shifts change rarely, and swiping revisits the same months often.
const SHIFT_MONTH_STALE_TIME = 5 * 60 * 1000;

const isWithinRange = (
  value: Temporal.Instant,
  start: Temporal.Instant,
  end: Temporal.Instant,
) => {
  return (
    Temporal.Instant.compare(value, start) >= 0 &&
    Temporal.Instant.compare(value, end) <= 0
  );
};

export function useShiftRange({
  start,
  end,
  overscanDays = 0,
  userId,
  courseId,
  scheduleId,
  enabled = true,
}: UseShiftRangeOptions) {
  const timeZone = useDisplayTimeZone();
  const requiredMonths = useMemo(
    () => shiftMonthsInRange(start, end),
    [start, end],
  );
  const loadedMonths = useMemo(
    () =>
      overscanDays > 0
        ? shiftMonthsInRange(
            addDays(start, -overscanDays, timeZone),
            addDays(end, overscanDays, timeZone),
          )
        : requiredMonths,
    [start, end, overscanDays, timeZone, requiredMonths],
  );
  const spareMonths = useMemo(
    () => loadedMonths.filter((month) => !requiredMonths.includes(month)),
    [loadedMonths, requiredMonths],
  );

  const utils = clientApi.useUtils();

  const filters = [userId ?? null, courseId ?? null, scheduleId ?? null];
  const monthsQuery = (
    scope: "required" | "spare",
    months: string[],
    isEnabled: boolean,
  ) =>
    queryOptions({
      queryKey: [
        SHIFT_RANGE_KEY,
        // Keep required and spare cache entries separate so they never share
        // toast metadata while still sharing the "shift-range" invalidation prefix.
        scope,
        // Inactive startup queries must not occupy a month key before cache seeding.
        isEnabled && months.length > 0 ? months.join("|") : null,
        ...filters,
      ],
      enabled: isEnabled && months.length > 0,
      initialData: () => {
        if (!isEnabled || months.length === 0) return undefined;
        const pages = months.map((cursor) =>
          utils.shift.list.getData({ cursor, userId, courseId, scheduleId }),
        );
        return pages.every((page) => page !== undefined) ? pages : undefined;
      },
      // Seeded pages may be invalidated, so let queryFn revalidate them.
      initialDataUpdatedAt: 0,
      queryFn: async () => {
        const pages = await Promise.all(
          months.map((cursor) =>
            utils.shift.list.fetch(
              { cursor, userId, courseId, scheduleId },
              {
                staleTime: SHIFT_MONTH_STALE_TIME,
                // The outer required query owns visible error toasts; inner
                // month fetches stay silent so spare requests never toast.
                meta: { suppressToast: true },
              },
            ),
          ),
        );
        return pages;
      },
      // Moving to another month keeps the shifts already loaded on screen
      // until the new ones arrive, unless the filters changed.
      placeholderData: (previous, previousQuery) =>
        months.length > 0 &&
        previousQuery?.queryKey
          .slice(3)
          .every((part, index) => part === filters[index])
          ? previous
          : undefined,
    });

  const shiftQuery = useQuery(monthsQuery("required", requiredMonths, enabled));
  // Spare-day months must not hold up or fail the range's own shifts, so they
  // wait for those, rather than joining their batched request. A placeholder
  // from the previous month counts as success while the real ones load.
  const isRangeLoaded =
    shiftQuery.isSuccess &&
    !shiftQuery.isPlaceholderData &&
    !shiftQuery.isFetching;
  const spareQuery = useQuery({
    // The key waits for the range's first load, so spare months already
    // cached by then seed it. It then stays put while the range refetches.
    ...monthsQuery("spare", spareMonths, enabled && shiftQuery.isSuccess),
    enabled: enabled && spareMonths.length > 0 && isRangeLoaded,
    // Off-screen days failing is not worth an error; the range shows its own.
    meta: { suppressToast: true },
  });

  // Opportunistically prefetch the month before and after the loaded months.
  // Strings, so moving a day within the same months does not prefetch again.
  const beforeCursor = loadedMonths.length
    ? offsetShiftMonth(loadedMonths[0]!, -1)
    : null;
  const afterCursor = loadedMonths.length
    ? offsetShiftMonth(loadedMonths[loadedMonths.length - 1]!, 1)
    : null;
  useEffect(() => {
    // Keep speculative work out of the visible range's initial request batch.
    if (!enabled || !beforeCursor || !afterCursor || !isRangeLoaded) return;

    for (const cursor of [beforeCursor, afterCursor]) {
      void utils.shift.list.prefetch(
        { cursor, userId, courseId, scheduleId },
        { staleTime: SHIFT_MONTH_STALE_TIME, meta: { suppressToast: true } },
      );
    }
  }, [
    enabled,
    beforeCursor,
    afterCursor,
    userId,
    courseId,
    scheduleId,
    utils.shift.list,
    isRangeLoaded,
  ]);

  const monthShifts = useMemo(() => {
    if (!shiftQuery.data) return [] as ListShift[];

    const byId = new Map<string, ListShift>();

    for (const page of [...shiftQuery.data, ...(spareQuery.data ?? [])]) {
      for (const shift of page.shifts ?? []) {
        if (!shift.canceled && !byId.has(shift.id)) {
          byId.set(shift.id, shift);
        }
      }
    }

    return Array.from(byId.values()).sort((a, b) =>
      Temporal.Instant.compare(a.startAt, b.startAt),
    );
  }, [shiftQuery.data, spareQuery.data]);

  const shifts = useMemo(() => {
    return monthShifts.filter((shift) =>
      isWithinRange(shift.startAt, start, end),
    );
  }, [monthShifts, start, end]);

  return {
    shifts,
    monthShifts,
    months: requiredMonths,
    query: shiftQuery,
  };
}
