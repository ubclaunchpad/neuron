import type { AvailabilityAnswer } from "@/models/availability";
import {
  hasAnyAvailability,
  parseHoursPerWeek,
} from "@/utils/availabilityUtils";

/** Hours stay as typed until saved. Null slots mean no answer yet. */
export type Draft = { slots: string | null; hoursPerWeek: string };

export function toDraft(answer: AvailabilityAnswer | null | undefined): Draft {
  return {
    slots: answer?.slots ?? null,
    hoursPerWeek: answer?.hoursPerWeek?.toString() ?? "",
  };
}

/** Ignore hours on an empty week and compare valid limits numerically ("08" equals 8). */
export function isSameAnswer(a: Draft, b: Draft): boolean {
  if (a.slots !== b.slots) return false;
  if (a.hoursPerWeek === b.hoursPerWeek || !hasAnyAvailability(a.slots))
    return true;
  const hours = parseHoursPerWeek(a.hoursPerWeek);
  return hours !== undefined && hours === parseHoursPerWeek(b.hoursPerWeek);
}
