"use client";

import { cn } from "@/lib/utils";
import { DashboardAvailabilityPrompt } from "./dashboard-availability-prompt";
import {
  DashboardCheckInWidget,
  useDashboardCheckInShift,
} from "./dashboard-checkin-widget";
import { DashboardCoverageShifts } from "./dashboard-coverage-shifts";
import { DashboardGrid, DashboardLayout } from "./dashboard-layout";
import { DashboardUpcomingShifts } from "./dashboard-upcoming-shifts";
import { WithPermission } from "@/components/utils/with-permission";

export function VolunteerDashboard() {
  // The check-in tile only exists while a check-in is coming up. Without it,
  // drop its grid row so the two cards fill the page instead of leaving a gap.
  const checkInShift = useDashboardCheckInShift();

  return (
    <DashboardLayout>
      <WithPermission
        permissions={{
          permission: { "volunteer-profile": ["update", "view"] },
        }}
      >
        <DashboardAvailabilityPrompt />
      </WithPermission>
      <DashboardGrid
        className={cn(
          checkInShift &&
            "@min-[56rem]/dashboard:grid-rows-[minmax(0,1fr)_auto]",
        )}
      >
        {checkInShift && (
          <div className="min-w-0 @min-[56rem]/dashboard:col-start-2 @min-[56rem]/dashboard:row-start-2">
            <DashboardCheckInWidget shift={checkInShift} />
          </div>
        )}
        <div
          className={cn(
            "h-full min-h-0 min-w-0 @min-[56rem]/dashboard:col-start-1 @min-[56rem]/dashboard:row-start-1",
            checkInShift && "@min-[56rem]/dashboard:row-span-2",
          )}
        >
          <DashboardUpcomingShifts />
        </div>
        <div className="min-h-0 min-w-0 @min-[56rem]/dashboard:col-start-2 @min-[56rem]/dashboard:row-start-1">
          <DashboardCoverageShifts />
        </div>
      </DashboardGrid>
    </DashboardLayout>
  );
}
