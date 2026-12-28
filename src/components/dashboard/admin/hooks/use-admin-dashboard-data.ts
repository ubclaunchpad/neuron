"use client";

import { useCurrentTime } from "@/hooks/use-current-time";
import { usePermission } from "@/hooks/use-permission";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { groupByDay } from "@/lib/group-by-day";
import { Temporal } from "@/lib/temporal";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { programDayLabel, sortTodayShifts } from "../utils";

export const DASHBOARD_POLL_MS = 60_000;

export function useAdminDashboardData() {
  const now = useCurrentTime();
  const canViewAllShifts = usePermission({
    permission: { shifts: ["view-all"] },
  });

  const timeZone = useDisplayTimeZone();
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  // The classes to run are the program's day, wherever they're read from.
  const programToday = now.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate();
  const programDate = programToday.toString();

  const shiftsQuery = clientApi.shift.list.useQuery(
    { date: programDate, publishedOnly: true },
    {
      meta: { suppressToast: true },
      refetchInterval: DASHBOARD_POLL_MS,
    },
  );

  // The program's day can fall on two dates for someone far enough away.
  // Finished classes sort last, so put the earlier date back on top.
  const orderedToday = groupByDay(
    sortTodayShifts(shiftsQuery.data?.shifts ?? [], now),
    (shift) => shift.startAt,
    timeZone,
  )
    .sort((a, b) => Temporal.PlainDate.compare(a.date, b.date))
    .flatMap((group) => group.items);

  const attendanceAlertsQuery = clientApi.shift.attendance.alerts.useQuery(
    { date: programDate },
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

  const coverageItems = coverageQuery.data?.data ?? [];
  const coverageTotal = coverageQuery.data?.total ?? coverageItems.length;

  return {
    now,
    today,
    programDay: programDayLabel(programToday, timeZone),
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
