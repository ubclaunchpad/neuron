"use client";

import { Temporal } from "@/lib/temporal";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import type { ListShift } from "@/models/shift";
import { clientApi } from "@/trpc/client";

/** The schedule's month cache: a plain query built from shift.list, outside tRPC. */
export const SHIFT_RANGE_KEY = "shift-range";

type UseShiftRangeOptions = {
  start: Temporal.Instant;
  end: Temporal.Instant;
};

const toPlainDate = (instant: Temporal.Instant) =>
  instant.toZonedDateTimeISO(Temporal.Now.timeZoneId()).toPlainDate();

const formatMonthCursor = (pd: Temporal.PlainDate) =>
  `${pd.year.toString().padStart(4, "0")}-${pd.month
    .toString()
    .padStart(2, "0")}`;

const monthFromCursor = (cursor: string) =>
  Temporal.PlainDate.from(`${cursor}-01`);

const offsetCursor = (cursor: string, offset: number) =>
  formatMonthCursor(monthFromCursor(cursor).add({ months: offset }));

const monthsInRange = (start: Temporal.Instant, end: Temporal.Instant) => {
  let cursor = toPlainDate(start).with({ day: 1 });
  const endMonth = toPlainDate(end).with({ day: 1 });

  const months: string[] = [];
  while (Temporal.PlainDate.compare(cursor, endMonth) <= 0) {
    months.push(formatMonthCursor(cursor));
    cursor = cursor.add({ months: 1 });
  }

  return months;
};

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

export function useShiftRange({ start, end }: UseShiftRangeOptions) {
  const requiredMonths = useMemo(() => monthsInRange(start, end), [start, end]);
  const requiredMonthsKey = requiredMonths.join("|");

  const utils = clientApi.useUtils();

  const shiftQuery = useQuery({
    queryKey: [SHIFT_RANGE_KEY, requiredMonthsKey],
    initialData: () => {
      const pages = requiredMonths.map((cursor) =>
        utils.shift.list.getData({ cursor }),
      );
      return pages.every((page) => page !== undefined) ? pages : undefined;
    },
    // Seeded pages may be invalidated, so let queryFn revalidate them.
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const pages = await Promise.all(
        requiredMonths.map((cursor) =>
          utils.shift.list.fetch(
            { cursor },
            {
              staleTime: 5 * 60 * 1000, // 5 min, these change not very often
            },
          ),
        ),
      );
      return pages;
    },
  });

  // Opportunistically prefetch the month before and after the requested range
  useEffect(() => {
    // Keep speculative work out of the visible range's initial request batch.
    if (!shiftQuery.isSuccess || shiftQuery.isFetching) return;

    const beforeCursor = offsetCursor(requiredMonths[0]!, -1);
    const afterCursor = offsetCursor(
      requiredMonths[requiredMonths.length - 1]!,
      1,
    );

    void utils.shift.list.prefetch({ cursor: beforeCursor });
    void utils.shift.list.prefetch({ cursor: afterCursor });
  }, [
    requiredMonths,
    requiredMonthsKey,
    utils.shift.list,
    shiftQuery.isSuccess,
    shiftQuery.isFetching,
  ]);

  const monthShifts = useMemo(() => {
    if (!shiftQuery.data) return [] as ListShift[];

    const byId = new Map<string, ListShift>();

    for (const page of shiftQuery.data) {
      for (const shift of page.shifts ?? []) {
        if (!shift.canceled && !byId.has(shift.id)) {
          byId.set(shift.id, shift);
        }
      }
    }

    return Array.from(byId.values()).sort((a, b) =>
      Temporal.Instant.compare(a.startAt, b.startAt),
    );
  }, [shiftQuery.data]);

  const shifts = useMemo(
    () =>
      monthShifts.filter((shift) => isWithinRange(shift.startAt, start, end)),
    [monthShifts, start, end],
  );

  return { shifts, monthShifts, query: shiftQuery };
}
