import { Temporal } from "@/lib/temporal";
import type { CourseDB, ShiftDB } from "@/server/db/schema";
import { CHECK_IN } from "./check-in";
import { AttendanceStatus } from "./interfaces";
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
  status: ShiftStatus;
  cancelledByUser?: User;
  cancelReason?: string;
  canceledAt?: Temporal.Instant;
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
  [CoverageStatus.withdrawn]: 2,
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
    status: getShiftStatus(shiftDB),
    cancelledByUser: cancelledByUser,
    cancelReason: shiftDB.cancelReason ?? undefined,
    canceledAt: shiftDB.canceledAt ?? undefined,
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
      volunteer: getEmbeddedVolunteer(volunteer),
      attendance: getAttendanceSummary(volunteer.attendance) ?? null,
    })),
    coverageRequests: s.coverageRequests.map(getRosterCoverageSummary),
  } satisfies ListShiftWithRosterStatus;
}

export function getSingleShift(s: Shift) {
  return {
    ...getSingleShiftBase(s),
    volunteers: s.volunteers.map(getSingleShiftVolunteer),
  } as const;
}

export function getSingleShiftWithPersonalContext(
  s: Shift,
  viewerVolunteerUserId: string,
) {
  const personalVolunteer = s.volunteers.find(
    (volunteer) => volunteer.id === viewerVolunteerUserId,
  );
  const personalCoverage = getPersonalCoverage(s, viewerVolunteerUserId);
  return {
    ...getSingleShift(s),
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
  class: EmbeddedClass;
  instructors: User[];
  volunteers: EmbeddedVolunteer[];
};

export function getEmbeddedShift(s: {
  canceled?: boolean;
  id: string;
  date: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  class: EmbeddedClass;
  instructors: User[];
  volunteers: EmbeddedVolunteer[];
}): EmbeddedShift {
  return {
    canceled: s.canceled,
    id: s.id,
    date: s.date,
    startAt: s.startAt,
    endAt: s.endAt,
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
    volunteer: ReturnType<typeof getEmbeddedVolunteer>;
    attendance: ShiftAttendanceSummary | null;
  }[];
  coverageRequests: ShiftCoverageSummary[];
};

export type AttendanceAlertKind = "missing" | "late";

export type AttendanceAlertStatus =
  | "overdue"
  | "missed-check-in"
  | "missed-shift"
  | "late";

export type AttendanceAlert = {
  shiftId: string;
  className: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  volunteer: EmbeddedVolunteer;
  kind: AttendanceAlertKind;
  status: AttendanceAlertStatus;
  checkedInAt: Temporal.Instant | null;
};

function attendanceAlertPriority(alert: AttendanceAlert): number {
  switch (alert.status) {
    case "overdue":
    case "missed-check-in":
      return 0;
    case "missed-shift":
      return 1;
    case "late":
      return 2;
  }
}

export function buildAttendanceAlerts(
  shifts: readonly Shift[],
  now: Temporal.Instant,
): AttendanceAlert[] {
  const alerts: AttendanceAlert[] = [];

  for (const s of shifts) {
    if (s.canceled) continue;
    const elapsedMs = now.epochMilliseconds - s.startAt.epochMilliseconds;
    if (elapsedMs < 0) continue;

    const finished = now.epochMilliseconds >= s.endAt.epochMilliseconds;
    const late = elapsedMs > CHECK_IN.lateAfter * 60_000;
    const closed = elapsedMs > CHECK_IN.close * 60_000;

    for (const volunteer of s.volunteers) {
      const status = volunteer.attendance?.status;
      if (
        (!status || status === AttendanceStatus.absent) &&
        (late || finished)
      ) {
        alerts.push({
          shiftId: s.id,
          className: s.class.name,
          startAt: s.startAt,
          endAt: s.endAt,
          volunteer: getEmbeddedVolunteer(volunteer),
          kind: "missing",
          status: finished
            ? "missed-shift"
            : closed
              ? "missed-check-in"
              : "overdue",
          checkedInAt: null,
        });
      } else if (status === AttendanceStatus.late) {
        alerts.push({
          shiftId: s.id,
          className: s.class.name,
          startAt: s.startAt,
          endAt: s.endAt,
          volunteer: getEmbeddedVolunteer(volunteer),
          kind: "late",
          status: "late",
          checkedInAt: volunteer.attendance?.checkedInAt ?? null,
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    const priorityDiff =
      attendanceAlertPriority(a) - attendanceAlertPriority(b);
    if (priorityDiff !== 0) return priorityDiff;
    const startDiff = a.startAt.epochMilliseconds - b.startAt.epochMilliseconds;
    if (startDiff !== 0) return startDiff;
    return `${a.volunteer.name} ${a.volunteer.lastName}`.localeCompare(
      `${b.volunteer.name} ${b.volunteer.lastName}`,
    );
  });
}

export type SingleShift = ReturnType<typeof getSingleShift>;
export type SingleShiftWithPersonalContext = SingleShift & {
  attendance?: ShiftAttendanceSummary;
  coverageRequest?: ShiftCoverageSummary;
};
export type SingleShiftWithRosterContext = SingleShift & {
  volunteers: Array<
    ReturnType<typeof getEmbeddedVolunteer> & {
      coveringFor?: ReturnType<typeof getEmbeddedVolunteer>;
      attendance: ShiftAttendanceSummary | null;
    }
  >;
  coverageRequests: ShiftCoverageSummary[];
};
