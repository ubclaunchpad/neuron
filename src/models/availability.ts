import type { VolunteerAvailabilityDB } from "@/server/db/schema";
import type { Volunteer } from "./volunteer";

export type AvailabilityAnswer = Pick<
  VolunteerAvailabilityDB,
  "slots" | "hoursPerWeek"
>;

export type TermAvailability = {
  /** Null until the volunteer answers for this term. */
  answer: AvailabilityAnswer | null;
  /** The latest earlier term with hours, offered as a starting point. */
  previous: (AvailabilityAnswer & { termName: string }) | null;
};

export type VolunteerWithAvailability = Volunteer & {
  availability: AvailabilityAnswer | null;
};
