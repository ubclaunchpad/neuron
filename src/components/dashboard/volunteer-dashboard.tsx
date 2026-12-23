"use client";

import { DashboardCheckInWidget } from "./dashboard-checkin-widget";
import { DashboardCoverageShifts } from "./dashboard-coverage-shifts";
import { DashboardGrid, DashboardLayout } from "./dashboard-layout";
import { DashboardUpcomingShifts } from "./dashboard-upcoming-shifts";

export function VolunteerDashboard() {
  return (
    <DashboardLayout>
      <DashboardGrid className="@min-[56rem]/dashboard:grid-rows-[minmax(0,1fr)_auto]">
        <div className="min-w-0 @min-[56rem]/dashboard:col-start-2 @min-[56rem]/dashboard:row-start-2">
          <DashboardCheckInWidget />
        </div>
        <div className="h-full min-h-0 min-w-0 @min-[56rem]/dashboard:col-start-1 @min-[56rem]/dashboard:row-span-2 @min-[56rem]/dashboard:row-start-1">
          <DashboardUpcomingShifts />
        </div>
        <div className="min-h-0 min-w-0 @min-[56rem]/dashboard:col-start-2 @min-[56rem]/dashboard:row-start-1">
          <DashboardCoverageShifts />
        </div>
      </DashboardGrid>
    </DashboardLayout>
  );
}
