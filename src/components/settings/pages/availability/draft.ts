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

/** Whether two drafts would save the same answer. Hours only count when a day
 * is on, since an empty week saves without them, and compare as numbers, so
 * "08" matches a saved 8. */
export function isSameAnswer(a: Draft, b: Draft): boolean {
  const hours = ({ slots, hoursPerWeek }: Draft) => {
    if (!hasAnyAvailability(slots ?? undefined)) return "";
    const parsed = parseHoursPerWeek(hoursPerWeek);
    return parsed === undefined ? hoursPerWeek : String(parsed);
  };
  return a.slots === b.slots && hours(a) === hours(b);
}
