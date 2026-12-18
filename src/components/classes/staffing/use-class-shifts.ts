import { useMemo } from "react";
import { buildAssignmentSchedules } from "@/lib/assignment-schedules";
import type { ListClass } from "@/models/class";
import { scheduleShifts } from "./prototype-data";

/** Project a term's classes onto a recurring Sunday-based week of shifts. */
export function useClassShifts(classes: ListClass[] | undefined) {
  return useMemo(
    () => scheduleShifts(buildAssignmentSchedules(classes ?? [])),
    [classes],
  );
}
