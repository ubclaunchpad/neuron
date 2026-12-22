"use client";

import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { useCurrentTime } from "@/hooks/use-current-time";
import { usePermission } from "@/hooks/use-permission";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { clientApi } from "@/trpc/client";
import { shiftPriority } from "../utils";

export function useAdminDashboardData() {
  const now = useCurrentTime();
  const canViewAllShifts = usePermission({
    permission: { shifts: ["view-all"] },
  });

  const todayZdt = now.toZonedDateTimeISO(NEURON_TIMEZONE);
  const today = todayZdt.toPlainDate();
  const todayStart = todayZdt.startOfDay().toInstant();
  const todayEnd = todayZdt
    .startOfDay()
    .add({ days: 1 })
    .subtract({ milliseconds: 1 })
    .toInstant();

  const { shifts, query: shiftsQuery } = useShiftRange({
    start: todayStart,
    end: todayEnd,
    enabled: true,
  });

  const orderedToday = [...shifts].sort((a, b) => {
    const priorityDiff = shiftPriority(a, now) - shiftPriority(b, now);
    if (priorityDiff !== 0) return priorityDiff;
    return a.startAt.epochMilliseconds - b.startAt.epochMilliseconds;
  });

  const attendanceAlertsQuery = clientApi.attendance.alerts.useQuery(
    undefined,
    {
      enabled: canViewAllShifts,
      meta: { suppressToast: true },
      refetchInterval: 60_000,
    },
  );
  const attendanceAlerts = attendanceAlertsQuery.data ?? [];
  const alertShiftIds = Array.from(
    new Set(attendanceAlerts.map((alert) => alert.shiftId)),
  );

  const coverageQuery = clientApi.coverage.list.useInfiniteQuery(
    {
      status: "open",
      from: now,
      sortOrder: "asc",
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      placeholderData: (previous) => previous,
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    },
  );

  const coverageItems = (coverageQuery.data?.pages.flatMap(
    (page) => page.data,
  ) ?? []) as ListCoverageRequestBase[];

  return {
    now,
    today,
    orderedToday,
    shiftsQuery,
    attendanceAlerts,
    alertShiftIds,
    attendanceAlertsQuery,
    coverageItems,
    coverageQuery,
  };
}
