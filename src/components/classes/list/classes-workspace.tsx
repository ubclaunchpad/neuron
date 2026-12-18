"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import Link from "next/link";

import { ClassDetailsAside } from "@/components/classes/list/class-details-aside";
import { ClassesEmptyView } from "@/components/classes/list/classes-empty-view";
import { ClassCategoriesNav } from "@/components/classes/list/content/class-categories-nav";
import { ClassesWorkspaceHeader } from "@/components/classes/list/components/classes-workspace-header";
import {
  ClassesToolbar,
  CLASS_FILTER_QUERY_KEY,
} from "@/components/classes/list/components/classes-toolbar";
import type { ClassCardStaffing } from "@/components/classes/list/components/class-card";
import { ClassesScheduleView } from "@/components/classes/schedule/classes-schedule-view";
import { useHighlightStaffing } from "@/components/classes/staffing/use-highlight-staffing";
import { useStaffing } from "@/components/classes/staffing/staffing-provider";
import type { AssignmentShift } from "@/components/classes/staffing/prototype-data";
import { CalendarView } from "@/components/fullcalendar";
import {
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
} from "@/components/page-layout";
import { Button } from "@/components/primitives/button";
import { useFilterBarState } from "@/components/ui/filter-bar";
import { SkeletonAside } from "@/components/ui/skeleton";
import { Toggle } from "@/components/ui/toggle";
import { Loader } from "@/components/utils/loader";
import { WithPermission } from "@/components/utils/with-permission";
import {
  classMatches,
  shiftMatches,
  summarizeClassStaffing,
  type ShiftFilters,
} from "@/lib/class-staffing";
import { cn } from "@/lib/utils";
import type { ListClass } from "@/models/class";
import AddIcon from "@public/assets/icons/add.svg";
import { ClassListSkeleton } from "./class-list-skeleton";
import { useClassesPage, type ClassesView } from "./class-list-view";
import { ClassList } from "./content/class-list";

type ClassesWorkspaceProps = {
  view: ClassesView;
  setView: (view: ClassesView) => void;
  classes: ListClass[] | undefined;
  shifts: AssignmentShift[];
  isLoading: boolean;
  hasTerms: boolean;
  termId: string | null;
  onSelectTerm: (termId: string) => void;
};

/** Floating like the calendar's "Now" button, so it stays in reach while scrolling. */
function HighlightStaffingPill({
  pressed,
  onPressedChange,
  className,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  className?: string;
}) {
  return (
    <Toggle
      variant="outline"
      size="sm"
      pressed={pressed}
      onPressedChange={onPressedChange}
      aria-label="Highlight classes that need volunteers"
      className={cn(
        "pointer-events-auto z-20 bg-background shadow-xl shadow-black/25",
        pressed && "bg-amber-50 text-amber-900",
        className,
      )}
    >
      <Sparkles
        className={pressed ? "fill-yellow-400 text-yellow-500" : undefined}
      />{" "}
      Highlight staffing
    </Toggle>
  );
}

function uniqueOptions(values: string[]) {
  return [...new Set(values)].sort().map((value) => ({ label: value, value }));
}

/** Header, filters, content and aside shared by the list and schedule views. */
export function ClassesWorkspace({
  view,
  setView,
  classes,
  shifts,
  isLoading,
  hasTerms,
  termId,
  onSelectTerm,
}: ClassesWorkspaceProps) {
  const staffing = useStaffing();
  const assignments = staffing?.assignments ?? null;
  const { openAsideFor, expandedShiftId, contentScrollRef } = useClassesPage();
  const [filterValues, setFilterValues] = useFilterBarState(
    CLASS_FILTER_QUERY_KEY,
  );
  const [search, setSearch] = useState("");
  const [highlightParam, setHighlight] = useHighlightStaffing();
  const highlight = highlightParam && !!staffing;
  const [calendarRange, setCalendarRange] = useState<
    typeof CalendarView.Week | typeof CalendarView.Day
  >(CalendarView.Week);
  const responsiveViews = useMemo(
    () => ({ wide: calendarRange, narrow: CalendarView.Day }),
    [calendarRange],
  );

  const filters = useMemo<ShiftFilters>(() => {
    const values = (key: string) => {
      const value = filterValues?.[key];
      return Array.isArray(value) ? value.map((option) => option.value) : [];
    };
    return {
      search,
      staffing: values("staffing"),
      instructors: values("instructors"),
      locations: values("locations"),
    };
  }, [filterValues, search]);

  const instructorOptions = useMemo(
    () => uniqueOptions(shifts.map((shift) => shift.instructor)),
    [shifts],
  );
  const locationOptions = useMemo(
    () => uniqueOptions(shifts.map((shift) => shift.location)),
    [shifts],
  );
  const matchingShiftIds = useMemo(
    () =>
      new Set(
        shifts
          .filter((shift) => shiftMatches(shift, filters, assignments))
          .map((shift) => shift.id),
      ),
    [shifts, filters, assignments],
  );
  const visibleClasses = useMemo(() => {
    const shiftsByClass = new Map<string, AssignmentShift[]>();
    for (const shift of shifts)
      shiftsByClass.set(shift.classId, [
        ...(shiftsByClass.get(shift.classId) ?? []),
        shift,
      ]);
    return classes?.filter((cls) =>
      classMatches(cls, shiftsByClass.get(cls.id) ?? [], filters, assignments),
    );
  }, [classes, shifts, filters, assignments]);

  const summaries = useMemo(
    () => (assignments ? summarizeClassStaffing(shifts, assignments) : null),
    [shifts, assignments],
  );
  const staffingFor = useCallback(
    (classId: string): ClassCardStaffing | undefined => {
      // Staffing chips only appear while highlighting is on.
      if (!highlight) return undefined;
      const summary = summaries?.get(classId);
      if (!summary) return undefined;
      return {
        needed: summary.needed,
        highlight,
        onOpenAction: () =>
          openAsideFor(
            classId,
            summary.firstNeedShiftId ?? summary.firstShiftId,
          ),
      };
    },
    [summaries, highlight, openAsideFor],
  );

  const clearFilters = () => {
    void setFilterValues(null);
    setSearch("");
  };
  const hasClasses = !!classes?.length;
  const isSchedule = view === "schedule";

  return (
    <>
      <PageLayoutHeader hideShadow={isSchedule} className="shrink-0">
        <ClassesWorkspaceHeader
          termId={termId}
          hasTerms={hasTerms}
          onSelectTerm={onSelectTerm}
        />
        {hasTerms && termId && (
          <ClassesToolbar
            view={view}
            onViewChange={setView}
            search={search}
            onSearchChange={setSearch}
            instructorOptions={instructorOptions}
            locationOptions={locationOptions}
            canStaff={!!staffing}
            onCalendarRangeChange={setCalendarRange}
          />
        )}
        {!isSchedule && <ClassCategoriesNav />}
      </PageLayoutHeader>

      <PageLayoutAside>
        <Suspense fallback={<SkeletonAside />}>
          <ClassDetailsAside />
        </Suspense>
      </PageLayoutAside>

      <PageLayoutContent
        ref={contentScrollRef}
        className={cn(
          isSchedule &&
            "flex h-auto flex-1 flex-col overflow-hidden [scrollbar-gutter:auto]",
        )}
      >
        {isSchedule ? (
          <div className="relative min-h-0 flex-1 [--now-button-left:calc(50%-8.5rem)]">
            <Loader isLoading={isLoading} fallback={<ClassListSkeleton />}>
              {hasClasses ? (
                <ClassesScheduleView
                  shifts={shifts}
                  matchingIds={matchingShiftIds}
                  assignments={assignments}
                  highlight={highlight}
                  selectedShiftId={expandedShiftId}
                  responsiveViews={responsiveViews}
                  onSelectShift={(shift) =>
                    openAsideFor(shift.classId, shift.id)
                  }
                />
              ) : (
                <ClassesEmptyView />
              )}
            </Loader>
            {staffing && hasClasses && (
              <HighlightStaffingPill
                pressed={highlight}
                onPressedChange={setHighlight}
                className="absolute bottom-6 left-1/2 -translate-x-1/2"
              />
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-6 p-9">
            {(isLoading || hasClasses) && (
              <WithPermission
                permissions={{ permission: { classes: ["create"] } }}
              >
                <Button asChild>
                  <Link
                    href={{
                      pathname: "classes/edit",
                      query: { term: termId },
                    }}
                  >
                    <AddIcon />
                    Create Class
                  </Link>
                </Button>
              </WithPermission>
            )}

            <Loader isLoading={isLoading} fallback={<ClassListSkeleton />}>
              {!hasClasses ? (
                <ClassesEmptyView />
              ) : !visibleClasses?.length ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
                  <p>No classes match the current search and filters.</p>
                  <Button variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </div>
              ) : (
                <ClassList classes={visibleClasses} staffingFor={staffingFor} />
              )}
            </Loader>
          </div>
        )}
        {!isSchedule && staffing && hasClasses && (
          <div className="pointer-events-none sticky bottom-6 z-20 flex h-0 justify-center">
            <HighlightStaffingPill
              pressed={highlight}
              onPressedChange={setHighlight}
              className="absolute bottom-0"
            />
          </div>
        )}
      </PageLayoutContent>
    </>
  );
}
