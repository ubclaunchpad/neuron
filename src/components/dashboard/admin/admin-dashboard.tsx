"use client";

import { useState } from "react";
import { CoverageAsideById } from "@/components/coverage/list/coverage-aside";
import { ShiftDetailsAsideById } from "@/components/schedule/shift-details-aside";
import { WithPermission } from "@/components/utils/with-permission";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { DashboardGrid, DashboardLayout } from "../dashboard-layout";
import { MissingCheckInsCard } from "./components/missing-check-ins-card";
import { OpenCoverageCard } from "./components/open-coverage-card";
import { PendingVerificationCard } from "./components/pending-verification-card";
import { TodayClassesCard } from "./components/today-classes-card";
import {
  DASHBOARD_POLL_MS,
  useAdminDashboardData,
} from "./hooks/use-admin-dashboard-data";

type ActiveAside =
  | {
      kind: "shift";
      source: "missing";
      id: string;
      alertKey: string | null;
      ids: string[];
    }
  | { kind: "shift"; source: "today"; id: string; ids: string[] }
  | { kind: "coverage"; id: string; ids: string[] };

export function AdminDashboard() {
  // Keep the last selected record mounted while the panel animates closed, and
  // freeze navigation IDs on open so resolving the active item does not strand
  // prev/next controls mid-review.
  const [asideOpen, setAsideOpen] = useState(false);
  const [activeAside, setActiveAside] = useState<ActiveAside | null>(null);
  const {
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
  } = useAdminDashboardData();

  const openAside = (next: ActiveAside) => {
    setActiveAside(next);
    setAsideOpen(true);
  };

  const firstAlertKey = (shiftId: string) => {
    const match = attendanceAlerts.find((a) => a.shiftId === shiftId);
    return match ? `${match.shiftId}-${match.volunteer.id}` : null;
  };

  const selected = asideOpen ? activeAside : null;

  return (
    <DashboardLayout
      asideOpen={asideOpen}
      onAsideOpenChange={setAsideOpen}
      asideAriaLabel={
        activeAside?.kind === "coverage"
          ? "Coverage request details"
          : "Shift details"
      }
      aside={
        activeAside?.kind === "shift" ? (
          <ShiftDetailsAsideById
            shiftId={activeAside.id}
            shiftIds={activeAside.ids}
            refetchInterval={asideOpen ? DASHBOARD_POLL_MS : undefined}
            timeZone={NEURON_TIMEZONE}
            onSelectShift={(id) =>
              setActiveAside(
                activeAside.source === "missing"
                  ? { ...activeAside, id, alertKey: firstAlertKey(id) }
                  : { ...activeAside, id },
              )
            }
          />
        ) : activeAside?.kind === "coverage" ? (
          <CoverageAsideById
            coverageId={activeAside.id}
            orderedIds={activeAside.ids}
            refetchInterval={asideOpen ? DASHBOARD_POLL_MS : undefined}
            timeZone={NEURON_TIMEZONE}
            onSelectCoverage={(id) => setActiveAside({ ...activeAside, id })}
          />
        ) : null
      }
    >
      <DashboardGrid>
        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <WithPermission
            permissions={{ permission: { shifts: ["view-all"] } }}
          >
            <div className="flex max-h-96 min-h-0 shrink-0 flex-col @min-[56rem]/dashboard:max-h-[45%]">
              <MissingCheckInsCard
                items={attendanceAlerts}
                now={now}
                isLoading={attendanceAlertsQuery.isPending}
                isError={
                  attendanceAlertsQuery.isError && !attendanceAlertsQuery.data
                }
                onRetry={() => void attendanceAlertsQuery.refetch()}
                selectedAlertKey={
                  selected?.kind === "shift" && selected.source === "missing"
                    ? selected.alertKey
                    : null
                }
                onSelectAlert={(id, alertKey) =>
                  openAside({
                    kind: "shift",
                    source: "missing",
                    id,
                    alertKey,
                    ids: alertShiftIds,
                  })
                }
              />
            </div>
          </WithPermission>
          <div className="min-h-0 flex-1">
            <TodayClassesCard
              shifts={orderedToday}
              today={today}
              now={now}
              isLoading={shiftsQuery.isPending}
              isError={shiftsQuery.isError && !shiftsQuery.data}
              onRetry={() => void shiftsQuery.refetch()}
              selectedShiftId={
                selected?.kind === "shift" && selected.source === "today"
                  ? selected.id
                  : null
              }
              onSelectShift={(id) =>
                openAside({
                  kind: "shift",
                  source: "today",
                  id,
                  ids: orderedToday.map((shift) => shift.id),
                })
              }
            />
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="min-h-0 flex-1">
            <OpenCoverageCard
              items={coverageItems}
              totalCount={coverageTotal}
              today={today}
              now={now}
              isLoading={coverageQuery.isPending}
              isError={coverageQuery.isError && !coverageQuery.data}
              onRetry={() => void coverageQuery.refetch()}
              selectedCoverageId={
                selected?.kind === "coverage" ? selected.id : null
              }
              onSelectCoverage={(id) =>
                openAside({
                  kind: "coverage",
                  id,
                  ids: coverageItems.map((request) => request.id),
                })
              }
            />
          </div>
          <WithPermission permissions={{ permission: { users: ["view"] } }}>
            <div className="flex max-h-96 min-h-0 shrink-0 flex-col @min-[56rem]/dashboard:max-h-[45%]">
              <PendingVerificationCard />
            </div>
          </WithPermission>
        </div>
      </DashboardGrid>
    </DashboardLayout>
  );
}
