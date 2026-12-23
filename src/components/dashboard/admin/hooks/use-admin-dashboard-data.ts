"use client";

import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { useCurrentTime } from "@/hooks/use-current-time";
import { usePermission } from "@/hooks/use-permission";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { clientApi } from "@/trpc/client";
import { sortTodayShifts } from "../utils";

const DASHBOARD_POLL_MS = 60_000;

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

  // Poll today's shifts on the same cadence as attendance alerts (bypassing the
  // 5-minute schedule month cache) so both cards reflect live check-ins together.
  const { shifts, query: shiftsQuery } = useShiftRange({
    start: todayStart,
    end: todayEnd,
    enabled: true,
    refetchInterval: DASHBOARD_POLL_MS,
    pageStaleTime: 0,
  });

  // Match Missing Check-ins by showing only published operational shifts on Home;
  // draft terms remain editable on /schedule and /classes.
  const orderedToday = sortTodayShifts(
    shifts.filter((shift) => shift.termPublished),
    now,
  );

  const attendanceAlertsQuery = clientApi.shift.attendance.alerts.useQuery(
    undefined,
    {
      enabled: canViewAllShifts,
      meta: { suppressToast: true },
      refetchInterval: DASHBOARD_POLL_MS,
    },
  );
  const attendanceAlerts = attendanceAlertsQuery.data ?? [];
  const alertShiftIds = Array.from(
    new Set(attendanceAlerts.map((alert) => alert.shiftId)),
  );

  // Floor `from` to the minute so 30s clock ticks do not churn query keys.
  const coverageFrom = now.round({
    smallestUnit: "minute",
    roundingMode: "floor",
  });

  const coverageQuery = clientApi.coverage.list.useQuery(
    {
      status: "open",
      from: coverageFrom,
      publishedOnly: true,
      sortOrder: "asc",
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      placeholderData: (previous) => previous,
      refetchInterval: DASHBOARD_POLL_MS,
    },
  );

  const coverageItems: readonly ListCoverageRequestBase[] =
    coverageQuery.data?.data ?? [];
  const coverageTotal = coverageQuery.data?.total ?? coverageItems.length;

  return {
    now,
    today,
    orderedToday,
    shiftsQuery,
    attendanceAlerts,
    alertShiftIds,
    attendanceAlertsQuery,
    coverageItems,
    coverageTotal,
    coverageQuery,
  };
}
