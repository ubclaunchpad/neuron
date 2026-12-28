import { Temporal } from "@/lib/temporal";
import type { CourseDB, ShiftDB } from "@/server/db/schema";
import type { AttendanceStatus, UserStatus } from "./interfaces";
import { type EmbeddedClass } from "./class";
import { getEmbeddedUser, type User } from "./user";
import {
  getEmbeddedVolunteer,
  type EmbeddedVolunteer,
  type Volunteer,
} from "./volunteer";
import {
  CoverageStatus,
  type CoverageStatus as CoverageStatusType,
} from "./api/coverage";
import { StringEnum } from "@/lib/base-enum";
import z from "zod";

export const ShiftStatusEnum = z.enum([
  "scheduled",
  "inprogress",
  "cancelled",
  "finished",
] as const);
export type ShiftStatus = z.infer<typeof ShiftStatusEnum>;
export const ShiftStatus = StringEnum.createFromType<ShiftStatus>({
  scheduled: "Upcoming",
  inprogress: "In Progress",
  cancelled: "Cancelled",
  finished: "Complete",
});

export type ShiftAttendance = {
  shiftId: string;
  volunteerUserId: string;
  status: AttendanceStatus;
  checkedInAt: Temporal.Instant | null;
  minutesWorked?: number | null;
};

export type ShiftCoverage = {
  id: string;
  shiftId: string;
  requestedAt: Temporal.Instant;
  status: CoverageStatusType;
  requesterCheckedIn?: boolean;
  requestingVolunteer: Volunteer;
  coveredByVolunteer?: Volunteer | null;
  category?: string;
  details?: string;
  comments?: string | null;
};

export type ShiftVolunteer = Volunteer & {
  attendance?: ShiftAttendance | null;
  coveringFor?: Volunteer | null;
};

export type Shift = {
  id: string;
  date: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  canceled: boolean;
  termPublished: boolean;
  status: ShiftStatus;
  cancelledByUser?: User;
  cancelReason?: string;
  canceledAt?: Temporal.Instant;
  /** The zone of the schedule's wall times, which may differ from the viewer's. */
  timeZone: string;
  class: EmbeddedClass;
  instructors: User[];
  volunteers: ShiftVolunteer[];
  coverageRequests: ShiftCoverage[];
};

export type ShiftAttendanceSummary = {
  shiftId: string;
  volunteerUserId: string;
  status: AttendanceStatus;
  checkedInAt: Temporal.Instant | null;
  minutesWorked?: number | null;
};

export type ShiftCoverageSummary = {
  id: string;
  requestedAt: Temporal.Instant;
  status: CoverageStatusType;
  requesterCheckedIn?: boolean;
  category?: string;
  requestingVolunteer: ReturnType<typeof getEmbeddedVolunteer>;
  coveredByVolunteer?: ReturnType<typeof getEmbeddedVolunteer> | null;
};

export const coverageStatusPriority: Record<CoverageStatusType, number> = {
  [CoverageStatus.open]: 0,
  [CoverageStatus.resolved]: 1,
  // An earlier withdrawal can coexist with the request cancelled by the shift.
  [CoverageStatus.cancelled]: 2,
  [CoverageStatus.withdrawn]: 3,
};

function getPersonalCoverage(
  s: Shift,
  viewerVolunteerUserId: string,
): ShiftCoverage | undefined {
  const relevantRequests = s.coverageRequests.filter(
    (coverage) =>
      coverage.requestingVolunteer.id === viewerVolunteerUserId ||
      coverage.coveredByVolunteer?.id === viewerVolunteerUserId,
  );

  return relevantRequests.sort(
    (a, b) =>
      coverageStatusPriority[a.status] - coverageStatusPriority[b.status],
  )[0];
}

export function buildShift(
  shiftDB: ShiftDB,
  classDB: CourseDB,
  termPublished: boolean,
  timeZone: string,
  cancelledByUser?: User,
  instructors: User[] = [],
  volunteers: ShiftVolunteer[] = [],
  coverageRequests: ShiftCoverage[] = [],
): Shift {
  return {
    id: shiftDB.id,
    date: shiftDB.date,
    startAt: shiftDB.startAt,
    endAt: shiftDB.endAt,
    canceled: shiftDB.canceled,
    termPublished,
    status: getShiftStatus(shiftDB),
    cancelledByUser: cancelledByUser,
    cancelReason: shiftDB.cancelReason ?? undefined,
    canceledAt: shiftDB.canceledAt ?? undefined,
    timeZone,
    class: {
      id: classDB.id,
      name: classDB.name,
      termId: classDB.termId,
      image: classDB.image ?? null,
      description: classDB.description ?? null,
      location: classDB.location ?? null,
      locationType: classDB.locationType ?? null,
      category: classDB.category,
      subcategory: classDB.subcategory ?? null,
    },
    instructors,
    volunteers,
    coverageRequests,
  } as const;
}

function getShiftStatus(
  shift: {
    canceled: boolean;
    startAt: Temporal.Instant;
    endAt: Temporal.Instant;
  },
  now: Temporal.Instant = Temporal.Now.instant(),
): ShiftStatus {
  if (shift.canceled) return ShiftStatus.cancelled;
  if (Temporal.Instant.compare(now, shift.endAt) >= 0) {
    return ShiftStatus.finished;
  }
  if (Temporal.Instant.compare(now, shift.startAt) >= 0) {
    return ShiftStatus.inprogress;
  }
  return ShiftStatus.scheduled;
}

function getAttendanceSummary(
  attendance?: ShiftAttendance | null,
): ShiftAttendanceSummary | undefined {
  if (!attendance) return undefined;

  return {
    shiftId: attendance.shiftId,
    volunteerUserId: attendance.volunteerUserId,
    status: attendance.status,
    checkedInAt: attendance.checkedInAt,
    minutesWorked: attendance.minutesWorked ?? undefined,
  };
}

function getCoverageSummary(coverage: ShiftCoverage): ShiftCoverageSummary {
  return {
    id: coverage.id,
    requestedAt: coverage.requestedAt,
    status: coverage.status,
    requesterCheckedIn: coverage.requesterCheckedIn ?? false,
    requestingVolunteer: getEmbeddedVolunteer(coverage.requestingVolunteer),
    coveredByVolunteer: coverage.coveredByVolunteer
      ? getEmbeddedVolunteer(coverage.coveredByVolunteer)
      : null,
  } as const;
}

// Only the roster response may include a requester's private reason.
function getRosterCoverageSummary(request: ShiftCoverage) {
  return { ...getCoverageSummary(request), category: request.category };
}

function getShiftCore(s: Shift) {
  return {
    id: s.id,
    date: s.date,
    startAt: s.startAt,
    endAt: s.endAt,
    canceled: s.canceled,
    termPublished: s.termPublished,
    status: s.status,
  } as const;
}

function getShiftClassSummary(s: Shift) {
  return {
    className: s.class.name,
    classDescription: s.class.description,
  } as const;
}

function getSingleShiftBase(s: Shift) {
  return {
    ...getShiftCore(s),
    ...getShiftClassSummary(s),
    cancelledByUser: s.cancelledByUser,
    cancelReason: s.cancelReason,
    canceledAt: s.canceledAt,
    timeZone: s.timeZone,
    class: s.class,
    instructors: s.instructors.map(getEmbeddedUser),
  } as const;
}

function getSingleShiftVolunteer(volunteer: ShiftVolunteer) {
  return {
    ...getEmbeddedVolunteer(volunteer),
    coveringFor: volunteer.coveringFor
      ? getEmbeddedVolunteer(volunteer.coveringFor)
      : undefined,
  } as const;
}

export function getListShift(s: Shift) {
  return {
    ...getShiftCore(s),
    ...getShiftClassSummary(s),
  } as const;
}

export function getListShiftWithPersonalStatus(
  s: Shift,
  viewerVolunteerUserId: string,
) {
  const personalVolunteer = s.volunteers.find(
    (volunteer) => volunteer.id === viewerVolunteerUserId,
  );
  const personalCoverage = getPersonalCoverage(s, viewerVolunteerUserId);

  return {
    ...getListShift(s),
    assigned: !!personalVolunteer,
    attendance: getAttendanceSummary(personalVolunteer?.attendance),
    coverageRequest: personalCoverage
      ? getCoverageSummary(personalCoverage)
      : undefined,
  } satisfies ListShiftWithPersonalStatus;
}

export function getListShiftWithRosterStatus(s: Shift) {
  return {
    ...getListShift(s),
    attendance: s.volunteers.map((volunteer) => ({
      volunteer: {
        ...getEmbeddedVolunteer(volunteer),
        status: volunteer.status,
      },
      attendance: getAttendanceSummary(volunteer.attendance) ?? null,
    })),
    coverageRequests: s.coverageRequests.map(getRosterCoverageSummary),
  } satisfies ListShiftWithRosterStatus;
}

export function getSingleShift(
  s: Shift,
  { includeVolunteers }: { includeVolunteers: boolean },
) {
  return {
    ...getSingleShiftBase(s),
    volunteers: includeVolunteers
      ? s.volunteers.map(getSingleShiftVolunteer)
      : undefined,
  } as const;
}

export function getSingleShiftWithPersonalContext(
  s: Shift,
  viewerVolunteerUserId: string,
  { includeVolunteers }: { includeVolunteers: boolean },
) {
  const personalVolunteer = s.volunteers.find(
    (volunteer) => volunteer.id === viewerVolunteerUserId,
  );
  const personalCoverage = getPersonalCoverage(s, viewerVolunteerUserId);
  return {
    ...getSingleShift(s, { includeVolunteers }),
    attendance: getAttendanceSummary(personalVolunteer?.attendance),
    coverageRequest: personalCoverage
      ? getCoverageSummary(personalCoverage)
      : undefined,
  } satisfies SingleShiftWithPersonalContext;
}

export function getSingleShiftWithRosterContext(s: Shift) {
  return {
    ...getSingleShiftBase(s),
    volunteers: s.volunteers.map((volunteer) => ({
      ...getSingleShiftVolunteer(volunteer),
      status: volunteer.status,
      attendance: getAttendanceSummary(volunteer.attendance) ?? null,
    })),
    coverageRequests: s.coverageRequests.map(getRosterCoverageSummary),
  } satisfies SingleShiftWithRosterContext;
}

export type EmbeddedShift = {
  canceled?: boolean;
  id: string;
  date: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  timeZone: string;
  class: EmbeddedClass;
  instructors: User[];
  volunteers?: EmbeddedVolunteer[];
};

export function getEmbeddedShift(s: {
  canceled?: boolean;
  id: string;
  date: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  timeZone: string;
  class: EmbeddedClass;
  instructors: User[];
  volunteers?: EmbeddedVolunteer[];
}): EmbeddedShift {
  return {
    canceled: s.canceled,
    id: s.id,
    date: s.date,
    startAt: s.startAt,
    endAt: s.endAt,
    timeZone: s.timeZone,
    class: s.class,
    instructors: s.instructors,
    volunteers: s.volunteers,
  };
}

export type ListShift = ReturnType<typeof getListShift>;
export type ListShiftWithPersonalStatus = ListShift & {
  assigned?: boolean;
  attendance?: ShiftAttendanceSummary;
  coverageRequest?: ShiftCoverageSummary;
};
export type ListShiftWithRosterStatus = ListShift & {
  attendance: {
    volunteer: ReturnType<typeof getEmbeddedVolunteer> & {
      status: UserStatus;
    };
    attendance: ShiftAttendanceSummary | null;
  }[];
  coverageRequests: ShiftCoverageSummary[];
};

export type SingleShift = ReturnType<typeof getSingleShift>;
export type SingleShiftWithPersonalContext = SingleShift & {
  attendance?: ShiftAttendanceSummary;
  coverageRequest?: ShiftCoverageSummary;
};
export type SingleShiftWithRosterContext = Omit<SingleShift, "volunteers"> & {
  volunteers: Array<
    ReturnType<typeof getSingleShiftVolunteer> & {
      status: UserStatus;
      attendance: ShiftAttendanceSummary | null;
    }
  >;
  coverageRequests: ShiftCoverageSummary[];
};
