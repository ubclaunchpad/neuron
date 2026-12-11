"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Check, GripVertical, Plus, Search, Star, X } from "lucide-react";
import { format } from "date-fns";
import { clientApi } from "@/trpc/client";
import { USE_FAKE_VOLUNTEERS } from "./assignment-config";
import type { AssignmentCandidate } from "@/models/assignment";
import type { SetAssignedInput } from "@/models/api/assignment";
import {
  AsideBody,
  AsideContainer,
  AsideDescription,
  AsideField,
  AsideFieldContent,
  AsideFieldLabel,
  AsideHeader,
  AsideSection,
  AsideSectionContent,
  AsideSectionTitle,
  AsideTitle,
} from "@/components/aside";
import { Avatar } from "@/components/primitives/avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UserList } from "@/components/users/user-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/members/search-input";
import { Tooltip } from "@/components/primitives/tooltip";
import { Separator } from "@/components/ui/separator";
import { formatTimeRange } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import {
  conflictingShift,
  volunteerAvailability,
  prefersClass,
  type Assignments,
  type AssignmentShift,
  type AssignmentVolunteer,
} from "./prototype-data";

const VOLUNTEER_DRAG_TYPE = "application/x-neuron-volunteer";

function ClassPreferenceStar() {
  return (
    <Tooltip content="Prefers this class">
      <span
        role="img"
        aria-label="Prefers this class"
        className="inline-flex shrink-0"
      >
        <Star aria-hidden className="size-3.5 fill-primary text-primary" />
      </span>
    </Tooltip>
  );
}

function VolunteerRow({
  volunteer,
  preferred,
  action,
  details,
  className,
  draggable = false,
  ...props
}: {
  volunteer: { name: string; email: string; image?: string };
  preferred: boolean;
  action: ReactNode;
  details?: ReactNode;
} & Omit<ComponentProps<"li">, "children">) {
  return (
    <li
      draggable={draggable}
      className={cn(
        "grid min-h-14 items-center gap-2 py-2.5",
        draggable
          ? "grid-cols-[0.875rem_2rem_minmax(0,1fr)_6rem]"
          : "grid-cols-[2rem_minmax(0,1fr)_6rem]",
        draggable &&
          "cursor-grab rounded-md transition-colors hover:bg-muted/40 active:cursor-grabbing",
        className,
      )}
      {...props}
    >
      {draggable && (
        <div aria-hidden className="flex items-center justify-center">
          <GripVertical className="size-3.5 text-muted-foreground/50" />
        </div>
      )}
      <Avatar
        className="size-8 rounded-md"
        src={volunteer.image ?? null}
        fallbackText={volunteer.name}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm font-medium leading-5">
          <span className="truncate" title={volunteer.name}>
            {volunteer.name}
          </span>
          {preferred && <ClassPreferenceStar />}
        </div>
        <p
          className="truncate text-xs leading-4 text-muted-foreground"
          title={volunteer.email}
        >
          {volunteer.email}
        </p>
        {details && <div className="mt-1 text-xs leading-4">{details}</div>}
      </div>
      <div className="flex items-center justify-center">{action}</div>
    </li>
  );
}

type AssignmentPanelProps = {
  shift: AssignmentShift;
  shifts: AssignmentShift[];
  volunteers: AssignmentVolunteer[];
  assignments: Assignments;
  onAssign: (
    volunteerId: string,
    assigned: boolean,
    overrides: SetAssignedInput["overrides"],
  ) => void | Promise<void>;
  assignedInfo: AssignmentCandidate[];
  isSaving: boolean;
  outsideFilters: boolean;
  onClearFilters: () => void;
};

export function AssignmentPanel({
  shift,
  shifts,
  volunteers,
  assignments,
  onAssign,
  assignedInfo,
  isSaving,
  outsideFilters,
  onClearFilters,
}: AssignmentPanelProps) {
  const [search, setSearch] = useState("");
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchQuery = search.trim().toLowerCase();
  const isSearching = searchQuery.length > 0;
  const includeUnavailable = isSearching || showUnavailable;
  const assignedIds = assignments[shift.scheduleId] ?? [];
  const assigned = volunteers.filter((volunteer) =>
    assignedIds.includes(volunteer.id),
  );
  const remaining = Math.max(0, shift.preferredCount - assigned.length);
  const candidatesQuery = clientApi.assignment.candidates.useInfiniteQuery(
    {
      scheduleId: shift.scheduleId,
      search: search.trim(),
      includeUnavailable,
      perPage: 50,
    },
    {
      enabled: !USE_FAKE_VOLUNTEERS,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    },
  );
  const localCandidates: AssignmentCandidate[] = volunteers
    .filter((person) => !assignedIds.includes(person.id))
    .map((volunteer) => {
      const conflict = conflictingShift(
        volunteer.id,
        shift,
        shifts,
        assignments,
      );
      const availability = volunteerAvailability(volunteer, shift);
      const workload = [
        ...new Map(
          shifts
            .filter((other) =>
              assignments[other.scheduleId]?.includes(volunteer.id),
            )
            .map((other) => [other.scheduleId, other]),
        ).values(),
      ];
      return {
        volunteer,
        availability,
        preferred: prefersClass(volunteer, shift.classId),
        active: true,
        conflict: conflict && {
          scheduleId: conflict.scheduleId,
          name: conflict.name,
          startAt: conflict.start.toISOString(),
          endAt: conflict.end.toISOString(),
        },
        weeklyCount: workload.length,
        weeklyHours: workload.reduce(
          (hours, other) => hours + other.duration / 60,
          0,
        ),
        canAssign: !conflict,
        requiresAvailabilityOverride: availability !== "available",
        requiresOverstaffingOverride: remaining === 0,
      };
    });
  const matchingCandidates = localCandidates.filter(({ volunteer }) =>
    `${volunteer.name} ${volunteer.email}`.toLowerCase().includes(searchQuery),
  );
  const availableCount = USE_FAKE_VOLUNTEERS
    ? matchingCandidates.filter(
        (candidate) =>
          candidate.availability === "available" && !candidate.conflict,
      ).length
    : (candidatesQuery.data?.pages[0]?.availableCount ?? 0);
  const unavailableCount = USE_FAKE_VOLUNTEERS
    ? matchingCandidates.length - availableCount
    : (candidatesQuery.data?.pages[0]?.unavailableCount ?? 0);
  const candidates = USE_FAKE_VOLUNTEERS
    ? localCandidates
    : (candidatesQuery.data?.pages.flatMap((page) => page.data) ?? []);
  const filtered = USE_FAKE_VOLUNTEERS
    ? matchingCandidates
        .filter(
          ({ availability, conflict }) =>
            includeUnavailable || (availability === "available" && !conflict),
        )
        .sort((a, b) => {
          const rank = (candidate: AssignmentCandidate) =>
            candidate.conflict
              ? 3
              : candidate.availability === "available"
                ? 0
                : candidate.availability === "unknown"
                  ? 1
                  : 2;
          return (
            Number(b.preferred) - Number(a.preferred) ||
            rank(a) - rank(b) ||
            a.volunteer.name.localeCompare(b.volunteer.name)
          );
        })
    : candidates;
  const draggedCandidate = candidates.find(
    ({ volunteer }) => volunteer.id === draggedId,
  );
  const canDragCandidates =
    !isSaving &&
    remaining > 0 &&
    candidates.some((candidate) => candidate.canAssign);
  const assignVolunteer = (id: string, assigned: boolean) => {
    const candidate = candidates.find((person) => person.volunteer.id === id);
    void onAssign(id, assigned, {
      availability: assigned && candidate?.availability !== "available",
      overstaffing: assigned && remaining === 0,
    });
  };

  return (
    <AsideContainer>
      <AsideHeader className="pb-4 pt-16 [&>[data-slot=aside-heading]]:space-y-1">
        <AsideTitle className="text-md leading-7">{shift.name}</AsideTitle>
        <AsideDescription className="text-xs leading-5">
          {shift.recurrenceLabel ?? `Every ${format(shift.start, "EEEE")}`} ·{" "}
          {formatTimeRange(shift.start, shift.end)}
        </AsideDescription>
      </AsideHeader>
      <AsideBody className="space-y-4 pt-4">
        {outsideFilters && (
          <Alert>
            <AlertDescription>
              {remaining
                ? "This shift does not match the current filters."
                : "Fully staffed; outside the current filters."}{" "}
              <Button
                variant="link"
                size="sm"
                className="text-sm"
                onClick={onClearFilters}
              >
                Clear filters
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <AsideSection
          className="gap-2"
          aria-labelledby="assigned-volunteers-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AsideSectionTitle
              id="assigned-volunteers-heading"
              className="font-sans text-sm font-medium"
            >
              Assigned volunteers{" "}
              <span className="ml-1.5 text-xs font-normal tabular-nums text-muted-foreground">
                {assigned.length}/{shift.preferredCount}
              </span>
            </AsideSectionTitle>
            <Badge variant="colored" color={remaining ? "warning" : "success"}>
              {remaining ? (
                `${remaining} needed`
              ) : (
                <>
                  <Check /> Fully staffed
                </>
              )}
            </Badge>
          </div>
          {assigned.length > 0 && (
            <ul className="divide-y divide-border/60">
              {assigned.map((volunteer) => {
                const info = assignedInfo.find(
                  (candidate) => candidate.volunteer.id === volunteer.id,
                );
                const availability = USE_FAKE_VOLUNTEERS
                  ? volunteerAvailability(volunteer, shift)
                  : (info?.availability ?? "unknown");
                const conflict = USE_FAKE_VOLUNTEERS
                  ? conflictingShift(volunteer.id, shift, shifts, assignments)
                  : info?.conflict;
                const warning =
                  !USE_FAKE_VOLUNTEERS && info?.active === false
                    ? "Volunteer is inactive"
                    : conflict
                      ? `Overlaps ${conflict.name}`
                      : availability === "unknown"
                        ? "Availability not provided"
                        : availability === "unavailable"
                          ? "Outside stated availability"
                          : null;
                return (
                  <VolunteerRow
                    key={volunteer.id}
                    volunteer={volunteer}
                    preferred={prefersClass(volunteer, shift.classId)}
                    action={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-foreground"
                        aria-label={`Remove ${volunteer.name}`}
                        disabled={isSaving}
                        onClick={() => assignVolunteer(volunteer.id, false)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    }
                    details={
                      warning && (
                        <p className="text-amber-700 dark:text-amber-400">
                          {warning}
                        </p>
                      )
                    }
                  />
                );
              })}
            </ul>
          )}
          {canDragCandidates && (
            <Button
              variant="ghost"
              className={cn(
                "h-14 min-h-14 w-full justify-start gap-2 rounded-md border border-dashed border-border px-0 py-2.5 text-sm! text-muted-foreground not-disabled:hover:border-primary/50 not-disabled:hover:bg-primary/5 not-disabled:hover:text-primary",
                isDropTarget &&
                  "border-primary bg-primary/10 text-primary not-disabled:hover:bg-primary/10",
              )}
              disabled={isSaving}
              aria-label="Add volunteers to this class"
              onClick={() => {
                searchRef.current?.querySelector("input")?.focus({
                  preventScroll: true,
                });
                searchRef.current?.scrollIntoView({ block: "nearest" });
              }}
              onDragOver={(event) => {
                if (isSaving || !draggedCandidate?.canAssign) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setIsDropTarget(true);
              }}
              onDragLeave={(event) => {
                if (
                  !(event.relatedTarget instanceof Node) ||
                  !event.currentTarget.contains(event.relatedTarget)
                ) {
                  setIsDropTarget(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                const volunteerId =
                  event.dataTransfer.getData(VOLUNTEER_DRAG_TYPE);
                const candidate = candidates.find(
                  ({ volunteer }) => volunteer.id === volunteerId,
                );
                setIsDropTarget(false);
                setDraggedId(null);
                if (
                  volunteerId !== draggedId ||
                  !candidate ||
                  !candidate.canAssign ||
                  isSaving
                ) {
                  return;
                }
                assignVolunteer(volunteerId, true);
              }}
            >
              <span className="flex size-8 shrink-0 items-center justify-center">
                <Plus className="size-4" />
              </span>
              <span className="truncate">
                {draggedCandidate
                  ? `Drop ${draggedCandidate.volunteer.name} here`
                  : "Add volunteers"}
              </span>
            </Button>
          )}
        </AsideSection>
        <Separator />

        <AsideSection
          className="gap-3"
          aria-labelledby="add-volunteers-heading"
        >
          <div className="flex items-center justify-between gap-2">
            <AsideSectionTitle
              id="add-volunteers-heading"
              className="font-sans text-sm font-medium"
            >
              Add volunteers
            </AsideSectionTitle>
            <span className="text-xs text-muted-foreground">
              {availableCount} available
            </span>
          </div>
          <SearchInput
            ref={searchRef}
            query={search}
            onQueryChange={setSearch}
            inputLabel="Search volunteers"
            placeholder="Search volunteers…"
            className="h-8 min-w-0 focus-within:border-ring [&_button:focus-visible]:opacity-100 [&_input]:h-full [&_input]:py-1 [&_input]:text-sm"
          />
          {!USE_FAKE_VOLUNTEERS && candidatesQuery.isLoading ? (
            <p
              className="py-7 text-center text-sm text-muted-foreground"
              role="status"
            >
              Loading volunteers…
            </p>
          ) : !USE_FAKE_VOLUNTEERS && candidatesQuery.isError ? (
            <div className="py-7 text-center text-sm text-muted-foreground">
              <p>Could not load volunteers.</p>
              <Button
                variant="link"
                size="sm"
                onClick={() => void candidatesQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div
              id="volunteer-candidates"
              className="py-7 text-center text-sm text-muted-foreground"
            >
              <Search className="mx-auto mb-3 size-5" />
              <p>
                {isSearching
                  ? `No volunteers match “${search.trim()}”.`
                  : includeUnavailable
                    ? "All volunteers are already assigned."
                    : "No available volunteers for this shift."}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-3">
                {search.trim() && (
                  <Button
                    variant="link"
                    size="sm"
                    className="text-sm"
                    onClick={() => setSearch("")}
                  >
                    Clear search
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <ul
              id="volunteer-candidates"
              className="-my-1 divide-y divide-border/60"
            >
              {filtered.map(
                ({
                  volunteer,
                  availability,
                  conflict,
                  weeklyCount,
                  weeklyHours,
                  canAssign,
                }) => {
                  const canAdd = canAssign && !isSaving;
                  return (
                    <VolunteerRow
                      key={volunteer.id}
                      volunteer={volunteer}
                      preferred={prefersClass(volunteer, shift.classId)}
                      draggable={canAdd && canDragCandidates}
                      className={
                        draggedId === volunteer.id ? "opacity-50" : undefined
                      }
                      onDragStart={(event) => {
                        if (!canAdd || remaining === 0) {
                          event.preventDefault();
                          return;
                        }
                        event.dataTransfer.setData(
                          VOLUNTEER_DRAG_TYPE,
                          volunteer.id,
                        );
                        event.dataTransfer.effectAllowed = "move";
                        setDraggedId(volunteer.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setIsDropTarget(false);
                      }}
                      action={
                        <Button
                          variant="ghost"
                          size="sm"
                          className={cn(
                            "w-fit px-2 text-sm! shadow-none has-[>svg]:px-2",
                            canAdd
                              ? "text-muted-foreground hover:text-foreground"
                              : "bg-muted text-muted-foreground disabled:opacity-100",
                          )}
                          disabled={!canAdd}
                          aria-label={`Add ${volunteer.name}${remaining === 0 ? " to this fully staffed shift" : ""}${availability !== "available" ? " outside confirmed availability" : ""}`}
                          onClick={() => assignVolunteer(volunteer.id, true)}
                        >
                          {conflict ? (
                            "Conflict"
                          ) : remaining === 0 ? (
                            "Add Anyways"
                          ) : availability === "available" ? (
                            <>
                              <Plus className="size-4" /> Add
                            </>
                          ) : (
                            "Add anyway"
                          )}
                        </Button>
                      }
                      details={
                        <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <span
                            className={cn(
                              conflict || availability === "unavailable"
                                ? "text-amber-700 dark:text-amber-400"
                                : availability === "available"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-muted-foreground",
                            )}
                          >
                            {conflict
                              ? `Overlaps ${conflict.name}`
                              : availability === "available"
                                ? "Available for full shift"
                                : availability === "unknown"
                                  ? "Availability not provided"
                                  : "Outside stated availability"}
                          </span>
                          <span className="text-muted-foreground">
                            <span aria-hidden className="mr-1.5 text-border">
                              ·
                            </span>
                            {USE_FAKE_VOLUNTEERS
                              ? `${weeklyCount} ${weeklyCount === 1 ? "shift" : "shifts"} / week`
                              : `${weeklyHours} h / week · ${weeklyCount} shifts / week (avg.)`}
                          </span>
                        </p>
                      }
                    />
                  );
                },
              )}
            </ul>
          )}
          {!USE_FAKE_VOLUNTEERS && candidatesQuery.hasNextPage && (
            <Button
              variant="link"
              size="sm"
              disabled={candidatesQuery.isFetchingNextPage}
              onClick={() => void candidatesQuery.fetchNextPage()}
            >
              {candidatesQuery.isFetchingNextPage
                ? "Loading…"
                : "Load more volunteers"}
            </Button>
          )}
          {!isSearching && unavailableCount > 0 && (
            <Button
              variant="link"
              size="sm"
              className="min-h-8 self-center text-xs! font-normal text-muted-foreground underline underline-offset-4 hover:text-foreground"
              aria-expanded={showUnavailable}
              aria-controls="volunteer-candidates"
              onClick={() => setShowUnavailable((current) => !current)}
            >
              {showUnavailable ? "Hide unavailable" : "Show unavailable"}
            </Button>
          )}
        </AsideSection>
        <Separator />
        <details className="group space-y-3">
          <summary className="cursor-pointer rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            Schedule details
          </summary>
          <AsideSectionContent>
            <AsideField inline>
              <AsideFieldLabel>Instructor</AsideFieldLabel>
              <AsideFieldContent>
                <UserList
                  users={
                    shift.instructor === "No instructors assigned"
                      ? []
                      : [{ id: shift.instructor, fullName: shift.instructor }]
                  }
                  emptyLabel="No instructors assigned"
                />
              </AsideFieldContent>
            </AsideField>
            <AsideField inline>
              <AsideFieldLabel>Location</AsideFieldLabel>
              <AsideFieldContent>{shift.location}</AsideFieldContent>
            </AsideField>
          </AsideSectionContent>
        </details>
      </AsideBody>
    </AsideContainer>
  );
}
