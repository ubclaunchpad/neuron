export { buildAssignmentSchedules } from "@/lib/assignment-schedules";
import {
  conflictingShift,
  initialAssignments,
  prefersClass,
  PROTOTYPE_VOLUNTEERS,
  scheduleShifts,
  volunteerAvailability,
  type AssignmentSchedule,
} from "./prototype-data";

/** Keep all staffing and preference data fictional, even with real schedules. */
export function createAssignmentPreview(schedules: AssignmentSchedule[]) {
  const classIds = [
    ...new Set(schedules.map((schedule) => schedule.classId)),
  ].sort();
  const volunteers = PROTOTYPE_VOLUNTEERS.map((volunteer, index) => ({
    ...volunteer,
    preferredClassIds: classIds.filter(
      (_, classIndex) => (classIndex + index) % 5 === 0,
    ),
  }));
  const assignments = initialAssignments(
    schedules.map((schedule) => ({ ...schedule, volunteerIds: [] })),
  );
  const shifts = scheduleShifts(schedules);

  shifts.forEach((shift, index) => {
    // A stable mix of empty, partly staffed, and staffed schedules.
    const target =
      index % 3 === 0
        ? 0
        : index % 3 === 1
          ? Math.max(0, shift.preferredCount - 1)
          : shift.preferredCount;
    const weeklyCount = (id: string) =>
      Object.values(assignments).filter((ids) => ids.includes(id)).length;
    assignments[shift.scheduleId] = volunteers
      .filter(
        (volunteer) =>
          volunteerAvailability(volunteer, shift) === "available" &&
          !conflictingShift(volunteer.id, shift, shifts, assignments),
      )
      .sort(
        (a, b) =>
          weeklyCount(a.id) - weeklyCount(b.id) ||
          Number(prefersClass(b, shift.classId)) -
            Number(prefersClass(a, shift.classId)) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, target)
      .map((volunteer) => volunteer.id);
  });

  return {
    schedules: schedules.map((schedule) => ({
      ...schedule,
      volunteerIds: assignments[schedule.scheduleId] ?? [],
    })),
    volunteers,
  };
}
