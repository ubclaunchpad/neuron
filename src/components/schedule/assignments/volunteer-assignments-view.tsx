"use client";

import { useCallback, useMemo, useState } from "react";
import type { EventClickInfo } from "@fullcalendar/react";
import { toast } from "sonner";
import { CalendarDays, MapPin, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { ClassesWorkspaceHeader } from "@/components/classes/list/components/classes-workspace-header";
import {
  FullCalendarProvider,
  FullCalendar,
  CalendarView,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import {
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
} from "@/components/page-layout";
import { SearchInput } from "@/components/members/search-input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  FilterBar,
  FilterBarRow,
  FilterBarTrigger,
  FilterBarContent,
  FilterBarMultiSelect,
  FilterBarAdd,
  FilterBarClear,
  useFilterBarState,
} from "@/components/ui/filter-bar";
import { AssignmentPanel } from "./assignment-panel";
import { USE_FAKE_VOLUNTEERS } from "./assignment-config";
import { clientApi } from "@/trpc/client";
import type { AssignmentSchedulesResult } from "@/models/assignment";
import type { SetAssignedInput } from "@/models/api/assignment";
import {
  initialAssignments,
  scheduleShifts,
  SCHEDULE_WEEK_START,
} from "./prototype-data";

const FILTER_QUERY_KEY = "assignmentFilters";
const STAFFING_OPTIONS = [
  { label: "Need Volunteers", value: "needs-volunteers" },
  { label: "Fully Staffed", value: "staffed" },
];
const CALENDAR_VIEWS = {
  [CalendarView.Week]: { titleFormat: () => "Weekly schedule" },
  [CalendarView.Day]: { titleFormat: () => "Weekly schedule" },
};

type VolunteerAssignmentsViewProps = {
  initialData: AssignmentSchedulesResult;
  termName: string;
  returnCategory?: string;
};

export function VolunteerAssignmentsView(props: VolunteerAssignmentsViewProps) {
  return (
    <FullCalendarProvider>
      {USE_FAKE_VOLUNTEERS ? (
        <AssignmentsCalendar {...props} />
      ) : (
        <LiveAssignmentsCalendar {...props} />
      )}
    </FullCalendarProvider>
  );
}

function LiveAssignmentsCalendar({
  initialData,
  ...navigation
}: VolunteerAssignmentsViewProps) {
  const query = clientApi.assignment.schedules.useQuery(
    { termId: initialData.termId },
    { initialData },
  );
  return <AssignmentsCalendar initialData={query.data} {...navigation} />;
}

function AssignmentsCalendar({
  initialData,
  termName,
  returnCategory,
}: VolunteerAssignmentsViewProps) {
  const utils = clientApi.useUtils();
  const router = useRouter();
  const selectTerm = useCallback(
    (termId: string) => {
      if (termId === initialData.termId) return;
      const query = new URLSearchParams({ term: termId });
      if (returnCategory) query.set("category", returnCategory);
      router.push(`/classes/assignments?${query.toString()}`);
    },
    [router, initialData.termId, returnCategory],
  );
  const { isNarrow, viewType } = useFullCalendarContext();
  const [preferredView, setPreferredView] = useState<
    typeof CalendarView.Week | typeof CalendarView.Day
  >(CalendarView.Week);
  const responsiveViews = useMemo(
    () => ({ wide: preferredView, narrow: CalendarView.Day }),
    [preferredView],
  );
  const { schedules, volunteers, assignedInfo } = initialData;
  const mutation = clientApi.assignment.setAssigned.useMutation({
    meta: { suppressToast: true },
  });
  const [isSaving, setIsSaving] = useState(false);
  const [fakeAssignments, setAssignments] = useState(() =>
    initialAssignments(schedules),
  );
  const assignments = USE_FAKE_VOLUNTEERS
    ? fakeAssignments
    : initialAssignments(schedules);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useFilterBarState(FILTER_QUERY_KEY);
  const [search, setSearch] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const shifts = useMemo(() => scheduleShifts(schedules), [schedules]);
  const selectedShift = shifts.find((shift) => shift.id === selectedId);
  const classOptions = useMemo(
    () =>
      [...new Set(shifts.map((shift) => shift.name))]
        .sort()
        .map((name) => ({ label: name, value: name })),
    [shifts],
  );
  const instructorOptions = useMemo(
    () =>
      [...new Set(shifts.map((shift) => shift.instructor))]
        .sort()
        .map((instructor) => ({ label: instructor, value: instructor })),
    [shifts],
  );
  const locationOptions = useMemo(
    () =>
      [...new Set(shifts.map((shift) => shift.location))]
        .sort()
        .map((location) => ({ label: location, value: location })),
    [shifts],
  );
  const matchingShifts = useMemo(
    () =>
      shifts.filter((shift) => {
        const staffing = Array.isArray(filters.staffing)
          ? filters.staffing
          : [];
        const classes = Array.isArray(filters.classes) ? filters.classes : [];
        const instructors = Array.isArray(filters.instructors)
          ? filters.instructors
          : [];
        const locations = Array.isArray(filters.locations)
          ? filters.locations
          : [];
        const staffed =
          (assignments[shift.scheduleId]?.length ?? 0) >= shift.preferredCount;
        return (
          shift.name.toLowerCase().includes(search.trim().toLowerCase()) &&
          (staffing.length === 0 ||
            staffing.some(
              ({ value }) =>
                value === (staffed ? "staffed" : "needs-volunteers"),
            )) &&
          (classes.length === 0 ||
            classes.some(({ value }) => value === shift.name)) &&
          (instructors.length === 0 ||
            instructors.some(({ value }) => value === shift.instructor)) &&
          (locations.length === 0 ||
            locations.some(({ value }) => value === shift.location))
        );
      }),
    [shifts, assignments, filters, search],
  );
  const events = useMemo(() => {
    const matchingIds = new Set(matchingShifts.map((shift) => shift.id));
    return shifts.map((shift) => {
      const staffed =
        (assignments[shift.scheduleId]?.length ?? 0) >= shift.preferredCount;
      const accentColor = staffed
        ? "var(--color-emerald-500, #10b981)"
        : "var(--color-amber-500, #f59e0b)";
      return {
        id: shift.id,
        title: shift.name,
        start: shift.start,
        end: shift.end,
        className: matchingIds.has(shift.id)
          ? ""
          : "calendar-event-muted opacity-50 grayscale hover:opacity-90 focus-visible:opacity-100",
        color: `color-mix(in srgb, ${accentColor} 6%, var(--card))`,
        extendedProps: {
          accentColor,
          staffingLabel: `${assignments[shift.scheduleId]?.length ?? 0}/${shift.preferredCount} · ${staffed ? "Staffed" : `${shift.preferredCount - (assignments[shift.scheduleId]?.length ?? 0)} needed`}`,
        },
      };
    });
  }, [matchingShifts, assignments, shifts]);
  const handleEventClick = useCallback((info: EventClickInfo) => {
    if (info.event.start) info.view.calendar.gotoDate(info.event.start);
    setSelectedId(info.event.id);
  }, []);

  async function updateAssignment(
    volunteerId: string,
    assigned: boolean,
    overrides: SetAssignedInput["overrides"],
  ) {
    if (!selectedShift) return;
    if (!USE_FAKE_VOLUNTEERS) {
      const input = {
        scheduleId: selectedShift.scheduleId,
        volunteerId,
        assigned,
        overrides,
      };
      const refresh = () =>
        Promise.all([
          utils.assignment.schedules.invalidate({ termId: initialData.termId }),
          utils.assignment.candidates.invalidate(),
          utils.class.invalidate(),
          utils.shift.invalidate(),
          utils.volunteer.invalidate(),
        ]);
      setIsSaving(true);
      try {
        const result = await mutation.mutateAsync(input);
        await refresh();
        if (result.changed)
          toast.success(assigned ? "Volunteer assigned" : "Volunteer removed", {
            description: selectedShift.name,
            duration: 8000,
            action: {
              label: "Undo",
              onClick: () => {
                void (async () => {
                  setIsSaving(true);
                  try {
                    await mutation.mutateAsync({
                      ...input,
                      assigned: !assigned,
                      overrides: { availability: true, overstaffing: true },
                      expectedRevision: result.revision,
                    });
                    await refresh();
                    toast.success("Assignment change undone");
                  } catch (error) {
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : "Could not undo this change.",
                    );
                    await refresh();
                  } finally {
                    setIsSaving(false);
                  }
                })();
              },
            },
          });
        setAnnouncement(
          assigned ? "Volunteer assigned." : "Volunteer removed.",
        );
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not update this assignment.",
        );
        await refresh();
      } finally {
        setIsSaving(false);
      }
      return;
    }
    setAssignments((current) => ({
      ...current,
      [selectedShift.scheduleId]: assigned
        ? [
            ...new Set([
              ...(current[selectedShift.scheduleId] ?? []),
              volunteerId,
            ]),
          ]
        : (current[selectedShift.scheduleId] ?? []).filter(
            (id) => id !== volunteerId,
          ),
    }));
    const name = volunteers.find(
      (volunteer) => volunteer.id === volunteerId,
    )?.name;
    setAnnouncement(
      `${name ?? "Volunteer"} ${assigned ? "added to" : "removed from"} ${selectedShift.name}'s schedule.`,
    );
    const scheduleId = selectedShift.scheduleId;
    toast.success(`${name ?? "Volunteer"} ${assigned ? "added" : "removed"}`, {
      description: `${selectedShift.name} · ${selectedShift.recurrenceLabel ?? "Every week"}`,
      duration: 8000,
      action: {
        label: "Undo",
        onClick: () => {
          setAssignments((current) => ({
            ...current,
            [scheduleId]: assigned
              ? (current[scheduleId] ?? []).filter((id) => id !== volunteerId)
              : [...new Set([...(current[scheduleId] ?? []), volunteerId])],
          }));
          setAnnouncement(
            `Undid assignment change for ${name ?? "volunteer"}.`,
          );
        },
      },
    });
  }

  return (
    <PageLayout
      open={!!selectedShift}
      onOpenChange={(open) => {
        if (!open) setSelectedId(null);
      }}
      mainMinWidth="min(360px, 100svw)"
      className="h-svh max-md:mr-0"
    >
      <PageLayoutHeader hideShadow className="shrink-0">
        <ClassesWorkspaceHeader
          view="planning"
          termId={initialData.termId}
          termName={termName}
          category={returnCategory}
          onSelectTerm={selectTerm}
        />
        <FilterBar queryKey={FILTER_QUERY_KEY} className="px-5 pb-4 sm:px-9">
          <FilterBarRow>
            <SearchInput
              query={search}
              onQueryChange={setSearch}
              placeholder="Search classes…"
              inputLabel="Search shifts"
              className="h-8 min-w-0 flex-1 sm:max-w-72 [&_input]:h-full [&_input]:py-1"
            />
            <FilterBarTrigger />
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              aria-label="Assignment calendar view"
              value={viewType ?? CalendarView.Week}
              onValueChange={(value) => {
                if (value === CalendarView.Week || value === CalendarView.Day) {
                  setPreferredView(value);
                }
              }}
            >
              <ToggleGroupItem
                value={CalendarView.Week}
                aria-label="Week view"
                disabled={isNarrow}
                title={
                  isNarrow ? "Week view needs more calendar space" : undefined
                }
              >
                Week
              </ToggleGroupItem>
              <ToggleGroupItem value={CalendarView.Day} aria-label="Day view">
                Day
              </ToggleGroupItem>
            </ToggleGroup>
          </FilterBarRow>
          <FilterBarContent>
            <FilterBarMultiSelect
              filterKey="staffing"
              label="Assignment status"
              icon={Users}
              options={STAFFING_OPTIONS}
              multiple
              searchable={false}
            />
            <FilterBarMultiSelect
              filterKey="classes"
              label="Class"
              icon={CalendarDays}
              options={classOptions}
              multiple
              searchPlaceholder="Search classes…"
            />
            <FilterBarMultiSelect
              filterKey="instructors"
              label="Instructor"
              icon={UserRound}
              options={instructorOptions}
              multiple
              searchPlaceholder="Search instructors…"
            />
            <FilterBarMultiSelect
              filterKey="locations"
              label="Location / online"
              icon={MapPin}
              options={locationOptions}
              multiple
              searchPlaceholder="Search locations…"
            />
            <FilterBarAdd />
            <FilterBarClear />
          </FilterBarContent>
        </FilterBar>
      </PageLayoutHeader>

      <PageLayoutAside ariaLabel="Volunteer assignments">
        {selectedShift && (
          <AssignmentPanel
            key={selectedShift.id}
            shift={selectedShift}
            shifts={shifts}
            volunteers={volunteers}
            assignedInfo={assignedInfo[selectedShift.scheduleId] ?? []}
            isSaving={isSaving}
            assignments={assignments}
            onAssign={updateAssignment}
            outsideFilters={
              !matchingShifts.some((shift) => shift.id === selectedShift.id)
            }
            onClearFilters={() => {
              void setFilters(null);
              setSearch("");
            }}
          />
        )}
      </PageLayoutAside>

      <PageLayoutContent className="flex h-auto flex-1 flex-col overflow-hidden [scrollbar-gutter:auto]">
        <div className="min-h-0 flex-1">
          <FullCalendar
            initialView={CalendarView.Week}
            initialDate={shifts[0]?.start ?? SCHEDULE_WEEK_START}
            responsiveViews={responsiveViews}
            weekdayOnly
            nowIndicator={false}
            views={CALENDAR_VIEWS}
            selectedEventId={selectedId}
            events={events}
            eventClick={handleEventClick}
          />
        </div>
      </PageLayoutContent>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </PageLayout>
  );
}
