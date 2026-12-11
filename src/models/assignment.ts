export type AssignmentVolunteer = {
  id: string;
  name: string;
  email: string;
  image?: string;
  availability?: string;
  preferredTimeCommitmentHours?: number;
  preferredClassIds: string[];
};

export type AssignmentSchedule = {
  id: string;
  /** The real schedule ID; multiple weekday cards can represent one schedule. */
  scheduleId: string;
  classId: string;
  name: string;
  day: number;
  hour: number;
  minute?: number;
  duration: number;
  preferredCount: number;
  instructor: string;
  location: string;
  volunteerIds: string[];
  recurrenceLabel?: string;
};

export type AssignmentShift = AssignmentSchedule & { start: Date; end: Date };
export type Assignments = Record<string, string[]>;
export type AvailabilityStatus = "available" | "unavailable" | "unknown";
export type AssignmentCandidate = {
  volunteer: AssignmentVolunteer;
  availability: AvailabilityStatus;
  preferred: boolean;
  active: boolean;
  conflict?: {
    scheduleId: string;
    name: string;
    startAt: string;
    endAt: string;
  };
  weeklyCount: number;
  weeklyHours: number;
  canAssign: boolean;
  requiresAvailabilityOverride: boolean;
  requiresOverstaffingOverride: boolean;
};

export type AssignmentSchedulesResult = {
  termId: string;
  schedules: AssignmentSchedule[];
  volunteers: AssignmentVolunteer[];
  assignedInfo: Record<string, AssignmentCandidate[]>;
};
