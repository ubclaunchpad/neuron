"use client";

import { useState } from "react";
import { CoverageAsideById } from "@/components/coverage/list/coverage-aside";
import { ShiftDetailsAsideById } from "@/components/schedule/shift-details-aside";
import { WithPermission } from "@/components/utils/with-permission";
import { DashboardGrid, DashboardLayout } from "../dashboard-layout";
import { MissingCheckInsCard } from "./components/missing-check-ins-card";
import { OpenCoverageCard } from "./components/open-coverage-card";
import { PendingVerificationCard } from "./components/pending-verification-card";
import { TodayClassesCard } from "./components/today-classes-card";
import { useAdminDashboardData } from "./hooks/use-admin-dashboard-data";

type ActiveAside =
  | { kind: "shift"; id: string; source: "today" | "missing" }
  | { kind: "coverage"; id: string };

export function AdminDashboard() {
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
    coverageQuery,
  } = useAdminDashboardData();

  return (
    <DashboardLayout
      asideOpen={!!activeAside}
      onAsideOpenChange={(open) => {
        if (!open) setActiveAside(null);
      }}
      asideAriaLabel={
        activeAside?.kind === "coverage"
          ? "Coverage request details"
          : "Shift details"
      }
      aside={
        <>
          {activeAside?.kind === "shift" && (
            <ShiftDetailsAsideById
              shiftId={activeAside.id}
              shiftIds={
                activeAside.source === "missing"
                  ? alertShiftIds
                  : orderedToday.map((shift) => shift.id)
              }
              onSelectShift={(id) =>
                setActiveAside({
                  kind: "shift",
                  id,
                  source: activeAside.source,
                })
              }
            />
          )}
          {activeAside?.kind === "coverage" && (
            <CoverageAsideById
              coverageId={activeAside.id}
              orderedIds={coverageItems.map((request) => request.id)}
              onSelectCoverage={(id) =>
                setActiveAside({ kind: "coverage", id })
              }
            />
          )}
        </>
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
                isLoading={attendanceAlertsQuery.isLoading}
                isError={attendanceAlertsQuery.isError}
                onRetry={() => void attendanceAlertsQuery.refetch()}
                selectedShiftId={
                  activeAside?.kind === "shift" ? activeAside.id : null
                }
                onSelectShift={(id) =>
                  setActiveAside({ kind: "shift", id, source: "missing" })
                }
              />
            </div>
          </WithPermission>
          <div className="min-h-0 flex-1">
            <TodayClassesCard
              shifts={orderedToday}
              today={today}
              now={now}
              isLoading={shiftsQuery.isLoading}
              isError={shiftsQuery.isError}
              onRetry={() => void shiftsQuery.refetch()}
              selectedShiftId={
                activeAside?.kind === "shift" ? activeAside.id : null
              }
              onSelectShift={(id) =>
                setActiveAside({ kind: "shift", id, source: "today" })
              }
            />
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="min-h-0 flex-1">
            <OpenCoverageCard
              items={coverageItems}
              today={today}
              now={now}
              isLoading={coverageQuery.isLoading}
              isError={coverageQuery.isError}
              onRetry={() => void coverageQuery.refetch()}
              selectedCoverageId={
                activeAside?.kind === "coverage" ? activeAside.id : null
              }
              onSelectCoverage={(id) =>
                setActiveAside({ kind: "coverage", id })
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
