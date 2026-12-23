"use client";

import { useCurrentTime } from "@/hooks/use-current-time";
import { usePermission } from "@/hooks/use-permission";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { clientApi } from "@/trpc/client";
import { sortTodayShifts } from "../utils";

export const DASHBOARD_POLL_MS = 60_000;

export function useAdminDashboardData() {
  const now = useCurrentTime();
  const canViewAllShifts = usePermission({
    permission: { shifts: ["view-all"] },
  });

  const today = now.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate();

  const shiftsQuery = clientApi.shift.list.useQuery(
    {
      date: today.toString(),
      publishedOnly: true,
    },
    {
      meta: { suppressToast: true },
      refetchInterval: DASHBOARD_POLL_MS,
    },
  );

  const orderedToday = sortTodayShifts(shiftsQuery.data?.shifts ?? [], now);

  const attendanceAlertsQuery = clientApi.shift.attendance.alerts.useQuery(
    { date: today.toString() },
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

  const coverageQuery = clientApi.coverage.list.useQuery(
    {
      status: "open",
      upcomingOnly: true,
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
