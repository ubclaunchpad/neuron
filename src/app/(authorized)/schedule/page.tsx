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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseAsString, parseAsStringEnum, useQueryState } from "nuqs";
import { ScheduleCalendarView } from "./schedule-calendar-view";

export type ScheduleView = "list" | "week";

export default function SchedulePage() {
  const [currentView, setCurrentView] = useQueryState(
    "view",
    parseAsStringEnum<ScheduleView>(["list", "week"])
      .withDefault("list")
      .withOptions({ clearOnDefault: false }),
  );
  const [shiftId, setShiftId] = useQueryState("shiftId", parseAsString);

  return (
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
              <ToggleGroup
                type="single"
                className="self-justify-end"
                value={currentView}
                onValueChange={(value) =>
                  value && void setCurrentView(value as ScheduleView)
                }
                variant="outline"
              >
                <ToggleGroupItem value="list" aria-label="List view">
                  List View
                </ToggleGroupItem>
                <ToggleGroupItem value="week" aria-label="Week view">
                  Week View
                </ToggleGroupItem>
              </ToggleGroup>
            </PageLayoutHeaderContent>
            <SchedulePageControls />
          </PageLayoutHeader>

          <PageLayoutAside>
            <ShiftDetailsAside />
          </PageLayoutAside>

          <PageLayoutContent className="flex-1 overflow-hidden [scrollbar-gutter:auto]">
            <div className="h-[calc(100dvh-var(--page-header-h))]">
              <ScheduleCalendarView currentView={currentView} />
            </div>
          </PageLayoutContent>
        </SchedulePageProvider>
      </FullCalendarProvider>
    </PageLayout>
  );
}
