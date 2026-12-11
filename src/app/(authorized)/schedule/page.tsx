"use client";

import { FullCalendarProvider } from "@/components/fullcalendar";
import {
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { SchedulePageProvider } from "@/components/schedule/schedule-page-context";
import { SchedulePageControls } from "@/components/schedule/schedule-page-controls";
import { ShiftDetailsAside } from "@/components/schedule/shift-details-aside";
import { ScheduleViewControls } from "@/components/schedule/schedule-view-controls";
import { ScheduleNavigationProvider } from "@/components/schedule/schedule-navigation-context";
import { parseAsString, useQueryState } from "nuqs";
import { ScheduleCalendarView } from "./schedule-calendar-view";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";
import { UserPlus } from "lucide-react";
import Link from "next/link";

export default function SchedulePage() {
  const [shiftId, setShiftId] = useQueryState("shiftId", parseAsString);

  return (
    <ScheduleNavigationProvider>
      <PageLayout
        open={!!shiftId}
        onOpenChange={(open) => {
          if (!open) void setShiftId(null);
        }}
      >
        <FullCalendarProvider>
          <SchedulePageProvider shiftId={shiftId} setShiftId={setShiftId}>
            <PageLayoutHeader hideShadow border="always">
              <PageLayoutHeaderContent className="items-center">
                <PageLayoutHeaderTitle>Schedule</PageLayoutHeaderTitle>
                <ScheduleViewControls />
                <WithPermission
                  permissions={{ permission: { classes: ["update"] } }}
                >
                  <Button asChild variant="outline" size="sm">
                    <Link href="/assignments">
                      <UserPlus /> Assign volunteers
                    </Link>
                  </Button>
                </WithPermission>
              </PageLayoutHeaderContent>
              <SchedulePageControls />
            </PageLayoutHeader>

            <PageLayoutAside>
              <ShiftDetailsAside />
            </PageLayoutAside>

            <PageLayoutContent className="flex-1 overflow-hidden [scrollbar-gutter:auto]">
              <div className="h-[calc(100dvh-var(--page-header-h))]">
                <ScheduleCalendarView />
              </div>
            </PageLayoutContent>
          </SchedulePageProvider>
        </FullCalendarProvider>
      </PageLayout>
    </ScheduleNavigationProvider>
  );
}
