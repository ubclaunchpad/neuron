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
  | { kind: "shift"; id: string; ids: string[] }
  | { kind: "coverage"; id: string; ids: string[] };

export function AdminDashboard() {
  // Keep the last selected record mounted while the panel animates closed, and
  // freeze the navigation id list on open so resolving the active item does not
  // strand prev/next controls mid-review.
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

  const openShiftAside = (id: string, ids: string[]) => {
    setActiveAside({ kind: "shift", id, ids });
    setAsideOpen(true);
  };

  const openCoverageAside = (id: string) => {
    setActiveAside({
      kind: "coverage",
      id,
      ids: coverageItems.map((request) => request.id),
    });
    setAsideOpen(true);
  };

  const selectedShiftId =
    asideOpen && activeAside?.kind === "shift" ? activeAside.id : null;
  const selectedCoverageId =
    asideOpen && activeAside?.kind === "coverage" ? activeAside.id : null;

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
        <>
          {activeAside?.kind === "shift" && (
            <ShiftDetailsAsideById
              shiftId={activeAside.id}
              shiftIds={activeAside.ids}
              onSelectShift={(id) =>
                setActiveAside({ kind: "shift", id, ids: activeAside.ids })
              }
            />
          )}
          {activeAside?.kind === "coverage" && (
            <CoverageAsideById
              coverageId={activeAside.id}
              orderedIds={activeAside.ids}
              onSelectCoverage={(id) =>
                setActiveAside({ kind: "coverage", id, ids: activeAside.ids })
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
                selectedShiftId={selectedShiftId}
                onSelectShift={(id) => openShiftAside(id, alertShiftIds)}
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
              selectedShiftId={selectedShiftId}
              onSelectShift={(id) =>
                openShiftAside(
                  id,
                  orderedToday.map((shift) => shift.id),
                )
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
              isLoading={coverageQuery.isLoading}
              isError={coverageQuery.isError}
              onRetry={() => void coverageQuery.refetch()}
              selectedCoverageId={selectedCoverageId}
              onSelectCoverage={openCoverageAside}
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
