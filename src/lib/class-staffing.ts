import type { AssignmentShift, Assignments } from "@/models/assignment";

export type StaffingState = "needs" | "staffed";

export const STAFFING_OPTIONS = [
  { label: "Needs volunteers", value: "needs" satisfies StaffingState },
  { label: "Fully staffed", value: "staffed" satisfies StaffingState },
];

type StaffedShift = Pick<AssignmentShift, "scheduleId" | "preferredCount">;

export function assignedCount(shift: StaffedShift, assignments: Assignments) {
  return assignments[shift.scheduleId]?.length ?? 0;
}

export function volunteersNeeded(
  shift: StaffedShift,
  assignments: Assignments,
) {
  return Math.max(0, shift.preferredCount - assignedCount(shift, assignments));
}

export function staffingState(
  shift: StaffedShift,
  assignments: Assignments,
): StaffingState {
  return volunteersNeeded(shift, assignments) > 0 ? "needs" : "staffed";
}

export type ShiftFilters = {
  search: string;
  staffing: string[];
  instructors: string[];
  locations: string[];
};

/** Empty filter groups match everything; staffing is ignored without assignments. */
export function shiftMatches(
  shift: Pick<
    AssignmentShift,
    "name" | "instructor" | "location" | "scheduleId" | "preferredCount"
  >,
  filters: ShiftFilters,
  assignments: Assignments | null,
) {
  const search = filters.search.trim().toLowerCase();
  return (
    shift.name.toLowerCase().includes(search) &&
    (filters.instructors.length === 0 ||
      filters.instructors.includes(shift.instructor)) &&
    (filters.locations.length === 0 ||
      filters.locations.includes(shift.location)) &&
    (!assignments ||
      filters.staffing.length === 0 ||
      filters.staffing.includes(staffingState(shift, assignments)))
  );
}

/** A class with schedules matches when any shift does; others only match plain search. */
export function classMatches(
  cls: { name: string },
  classShifts: Parameters<typeof shiftMatches>[0][],
  filters: ShiftFilters,
  assignments: Assignments | null,
) {
  if (classShifts.length > 0)
    return classShifts.some((shift) =>
      shiftMatches(shift, filters, assignments),
    );
  return (
    cls.name.toLowerCase().includes(filters.search.trim().toLowerCase()) &&
    filters.instructors.length === 0 &&
    filters.locations.length === 0 &&
    (!assignments || filters.staffing.length === 0)
  );
}

export type ClassStaffingSummary = {
  needed: number;
  /** First shift that still needs volunteers, for deep links. */
  firstNeedShiftId: string | null;
  firstShiftId: string;
};

/** Per-class volunteer demand; weekday projections of one schedule count once. */
export function summarizeClassStaffing(
  shifts: (StaffedShift & { id: string; classId: string })[],
  assignments: Assignments,
) {
  const summaries = new Map<string, ClassStaffingSummary>();
  const counted = new Set<string>();
  for (const shift of shifts) {
    const summary = summaries.get(shift.classId) ?? {
      needed: 0,
      firstNeedShiftId: null,
      firstShiftId: shift.id,
    };
    summaries.set(shift.classId, summary);
    if (counted.has(shift.scheduleId)) continue;
    counted.add(shift.scheduleId);
    const needed = volunteersNeeded(shift, assignments);
    summary.needed += needed;
    if (needed > 0) summary.firstNeedShiftId ??= shift.id;
  }
  return summaries;
}
