import {
  getEffectiveShiftVolunteers,
  isOnShiftRoster,
  publishedVisibilityConditions,
} from "./shiftQueries";
import { scheduleTimeZone } from "./scheduleRule";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { offsetShiftMonth, shiftMonthWindow } from "@/lib/shift-months";

import { CHECK_IN } from "@/models/check-in";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { CoverageStatus } from "@/models/api/coverage";
import type { CancelShiftInput, GetShiftsInput } from "@/models/api/shift";
import { AttendanceStatus, type Role } from "@/models/interfaces";
import {
  buildAttendanceAlerts,
  type AttendanceAlert,
} from "@/models/attendance";
import {
  buildShift,
  coverageStatusPriority,
  getListShift,
  getListShiftWithPersonalStatus,
  getListShiftWithRosterStatus,
  getSingleShift,
  getSingleShiftWithPersonalContext,
  getSingleShiftWithRosterContext,
  type ListShift,
  type ListShiftWithPersonalStatus,
  type ListShiftWithRosterStatus,
  type Shift,
  type ShiftAttendanceSummary,
  type SingleShift,
  type SingleShiftWithPersonalContext,
  type SingleShiftWithRosterContext,
} from "@/models/shift";
import { buildUser } from "@/models/user";
import { buildVolunteer } from "@/models/volunteer";
import { type Drizzle, type Transaction } from "@/server/db";
import { course, type CourseDB } from "@/server/db/schema/course";
import {
  instructorToSchedule,
  schedule,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import {
  coverageRequest,
  instructorToShift,
  shift,
  shiftAttendance,
  type ShiftDB,
  volunteerToShift,
} from "@/server/db/schema/shift";
import {
  instructorUserView,
  user,
  volunteerUserView,
} from "@/server/db/schema/user";
import { toMap } from "@/utils/arrayUtils";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type {
  INotificationEventService,
  ScheduleNotice,
} from "@/server/services/notificationEventService";
import { term } from "@/server/db/schema/course";
import {
  and,
  eq,
  exists,
  gt,
  gte,
  inArray,
  lt,
  lte,
  ne,
  notExists,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { requesterAttendanceQuery } from "./coverageQueries";

/** A shift's new time and the one it had. */
export type ShiftMove = {
  id: string;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  previousStartAt: Temporal.Instant;
  previousEndAt: Temporal.Instant;
};

type ShiftRow = {
  shift: ShiftDB;
  course: CourseDB;
  rrule: string;
  termPublished: boolean;
};

type ListShiftView =
  | ListShift
  | ListShiftWithPersonalStatus
  | ListShiftWithRosterStatus;

type SingleShiftView =
  | SingleShift
  | SingleShiftWithPersonalContext
  | SingleShiftWithRosterContext;

export interface CreateShiftParams {
  scheduleId: string;
  date: Temporal.PlainDate;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
}

export interface IShiftService {
  checkIn(
    shiftId: string,
    volunteerId: string,
  ): Promise<ShiftAttendanceSummary>;
  listWindow(input: GetShiftsInput): Promise<{
    cursor: string;
    shifts: ListShiftView[];
    nextCursor: string;
    prevCursor: string;
  }>;
  listAttendanceAlerts(
    now?: Temporal.Instant,
    date?: string,
  ): Promise<AttendanceAlert[]>;
  getShiftById(shiftId: string, userId: string): Promise<SingleShiftView>;
  getShiftsByIds(shiftIds: string[]): Promise<Shift[]>;
  createShift(input: CreateShiftParams, tx?: Transaction): Promise<string>;
  createShifts(
    scheduleId: string,
    meetings: Omit<CreateShiftParams, "scheduleId">[],
    tx: Transaction,
  ): Promise<string[]>;
  syncUpcomingStaff(scheduleId: string, tx: Transaction): Promise<void>;
  moveShifts(moves: ShiftMove[], tx: Transaction): Promise<void>;
  updateCancellationReason(input: CancelShiftInput): Promise<void>;
  cancelShift(
    input: CancelShiftInput,
    tx?: Transaction,
    batch?: ScheduleNotice,
  ): Promise<void>;
  assertValidShift(
    volunteerId: string,
    shiftId: string,
    tx?: Transaction,
  ): Promise<void>;
}

function sortCoverageRequestsByStatus(
  coverages: Shift["coverageRequests"],
): Shift["coverageRequests"] {
  return [...coverages].sort(
    (a, b) =>
      coverageStatusPriority[a.status] - coverageStatusPriority[b.status],
  );
}

export class ShiftService implements IShiftService {
  private readonly db: Drizzle;
  private readonly currentSessionService: ICurrentSessionService;
  private readonly notificationEventService: INotificationEventService;

  constructor({
    db,
    currentSessionService,
    notificationEventService,
  }: {
    db: Drizzle;
    currentSessionService: ICurrentSessionService;
    notificationEventService: INotificationEventService;
  }) {
    this.db = db;
    this.currentSessionService = currentSessionService;
    this.notificationEventService = notificationEventService;
  }

  private async getViewer(
    userId?: string,
  ): Promise<{ id: string; role: Role } | null> {
    if (!userId) return null;

    const [userRow] = await this.db
      .select({
        id: user.id,
        role: user.role,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!userRow) {
      throw new NeuronError(
        `User with id ${userId} was not found`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    return userRow;
  }

  private buildVolunteerVisibilityCondition(
    userId: string,
  ): SQL<unknown> | undefined {
    return or(
      exists(
        this.db
          .select({ one: sql`1` })
          .from(volunteerToShift)
          .where(
            and(
              eq(volunteerToShift.shiftId, shift.id),
              eq(volunteerToShift.volunteerUserId, userId),
            ),
          ),
      ),
      exists(
        this.db
          .select({ one: sql`1` })
          .from(coverageRequest)
          .where(
            and(
              eq(coverageRequest.shiftId, shift.id),
              eq(coverageRequest.requestingVolunteerUserId, userId),
              ne(coverageRequest.status, CoverageStatus.withdrawn),
            ),
          ),
      ),
      exists(
        this.db
          .select({ one: sql`1` })
          .from(coverageRequest)
          .where(
            and(
              eq(coverageRequest.shiftId, shift.id),
              eq(coverageRequest.coveredByVolunteerUserId, userId),
              eq(coverageRequest.status, CoverageStatus.resolved),
            ),
          ),
      ),
    );
  }

  private buildInstructorVisibilityCondition(userId: string): SQL<unknown> {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(instructorToShift)
        .where(
          and(
            eq(instructorToShift.shiftId, shift.id),
            eq(instructorToShift.instructorUserId, userId),
          ),
        ),
    );
  }

  private async hydrateShiftRows(rows: ShiftRow[]): Promise<Shift[]> {
    if (rows.length === 0) {
      return [];
    }

    // Gather references up front so the rest of the method can use cheap lookups.
    const shiftIds = rows.map((row) => row.shift.id);
    const cancelledByUserIds = [
      ...new Set(
        rows
          .map((row) => row.shift.cancelledByUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    // A month has far more assignments than people, so load only the IDs here
    // and each person once below.
    const volunteerAssignments = await this.db
      .select({
        shiftId: volunteerToShift.shiftId,
        volunteerUserId: volunteerToShift.volunteerUserId,
      })
      .from(volunteerToShift)
      .where(inArray(volunteerToShift.shiftId, shiftIds));

    const coverageRecords = await this.db
      .select({
        id: coverageRequest.id,
        shiftId: coverageRequest.shiftId,
        requestedAt: coverageRequest.requestedAt,
        status: coverageRequest.status,
        category: coverageRequest.category,
        details: coverageRequest.details,
        comments: coverageRequest.comments,
        requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
        coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
      })
      .from(coverageRequest)
      .where(inArray(coverageRequest.shiftId, shiftIds));

    const attendanceRecords = await this.db
      .select({
        shiftId: shiftAttendance.shiftId,
        userId: shiftAttendance.userId,
        status: shiftAttendance.status,
        checkedInAt: shiftAttendance.checkedInAt,
        minutesWorked: shiftAttendance.minutesWorked,
      })
      .from(shiftAttendance)
      .where(inArray(shiftAttendance.shiftId, shiftIds));

    const instructorAssignments = await this.db
      .select({
        shiftId: instructorToShift.shiftId,
        instructorUserId: instructorToShift.instructorUserId,
      })
      .from(instructorToShift)
      .where(inArray(instructorToShift.shiftId, shiftIds));
    const instructorIds = [
      ...new Set(instructorAssignments.map((row) => row.instructorUserId)),
    ];
    const instructorRows = instructorIds.length
      ? await this.db
          .select()
          .from(instructorUserView)
          .where(inArray(instructorUserView.id, instructorIds))
      : [];
    const instructorsById = new Map(
      instructorRows.map((row) => [row.id, buildUser(row)] as const),
    );

    // Only load cancel authors if at least one shift was cancelled.
    const cancelledByUsers = cancelledByUserIds.length
      ? await this.db
          .select()
          .from(user)
          .where(inArray(user.id, cancelledByUserIds))
      : [];
    const cancelledByUsersById = new Map(
      cancelledByUsers.map((u) => [u.id, buildUser(u)] as const),
    );

    // Coverage and attendance may reference people outside the planned staff.
    const volunteerIds = new Set([
      ...volunteerAssignments.map((row) => row.volunteerUserId),
      ...attendanceRecords.map((row) => row.userId),
    ]);
    for (const record of coverageRecords) {
      volunteerIds.add(record.requestingVolunteerUserId);
      if (record.coveredByVolunteerUserId) {
        volunteerIds.add(record.coveredByVolunteerUserId);
      }
    }
    const volunteerRows = volunteerIds.size
      ? await this.db
          .select()
          .from(volunteerUserView)
          .where(inArray(volunteerUserView.id, [...volunteerIds]))
      : [];
    const volunteersById = new Map(
      volunteerRows.map((row) => [row.id, buildVolunteer(row)] as const),
    );

    const plannedByShift = new Map<string, string[]>();
    for (const { shiftId, volunteerUserId } of volunteerAssignments) {
      const planned = plannedByShift.get(shiftId) ?? [];
      planned.push(volunteerUserId);
      plannedByShift.set(shiftId, planned);
    }

    // Create a dense map keyed by shift + volunteer to speed up lookups below.
    const attendanceByShiftUser = new Map<
      string,
      {
        shiftId: string;
        volunteerUserId: string;
        status: (typeof attendanceRecords)[number]["status"];
        checkedInAt: Temporal.Instant | null;
        minutesWorked: number | null;
      }
    >();
    for (const record of attendanceRecords) {
      const key = `${record.shiftId}:${record.userId}`;
      attendanceByShiftUser.set(key, {
        shiftId: record.shiftId,
        volunteerUserId: record.userId,
        status: record.status,
        checkedInAt: record.checkedInAt,
        minutesWorked: record.minutesWorked,
      });
    }

    // Group every coverage request with its shift so we can hydrate in one pass.
    const coverageByShift = new Map<string, Shift["coverageRequests"]>();
    for (const record of coverageRecords) {
      const requestingVolunteer = volunteersById.get(
        record.requestingVolunteerUserId,
      );
      if (!requestingVolunteer) {
        throw new NeuronError(
          `Requesting volunteer ${record.requestingVolunteerUserId} not found for coverage ${record.id}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      const coveredVolunteer = record.coveredByVolunteerUserId
        ? (volunteersById.get(record.coveredByVolunteerUserId) ?? null)
        : null;

      const shiftCoverage = {
        id: record.id,
        shiftId: record.shiftId,
        requestedAt: record.requestedAt,
        status: record.status,
        requesterCheckedIn: !!attendanceByShiftUser.get(
          `${record.shiftId}:${record.requestingVolunteerUserId}`,
        )?.checkedInAt,
        category: record.category,
        details: record.details,
        comments: record.comments,
        requestingVolunteer,
        coveredByVolunteer: coveredVolunteer,
      };

      const coveragesForShift =
        coverageByShift.get(record.shiftId) ??
        ([] as Shift["coverageRequests"]);
      coveragesForShift.push(shiftCoverage);
      coverageByShift.set(record.shiftId, coveragesForShift);
    }

    const instructorsByShift = new Map<
      string,
      ReturnType<typeof buildUser>[]
    >();
    for (const { shiftId, instructorUserId } of instructorAssignments) {
      const instructor = instructorsById.get(instructorUserId);
      if (!instructor) continue;
      const instructorsForShift = instructorsByShift.get(shiftId) ?? [];
      instructorsForShift.push(instructor);
      instructorsByShift.set(shiftId, instructorsForShift);
    }

    return rows.map((row) => {
      const coverageForShift = sortCoverageRequestsByStatus(
        coverageByShift.get(row.shift.id) ?? [],
      );
      const cancelledByUser = row.shift.cancelledByUserId
        ? cancelledByUsersById.get(row.shift.cancelledByUserId)
        : undefined;

      // Same rule as isOnEffectiveRoster. Cancelling a shift also closes its
      // handoffs, so a cancelled shift reads them as they last stood.
      const handoffs = coverageForShift.flatMap((coverage) =>
        coverage.coveredByVolunteer &&
        (coverage.status === CoverageStatus.resolved ||
          (row.shift.canceled && coverage.status === CoverageStatus.cancelled))
          ? [
              {
                from: coverage.requestingVolunteer,
                to: coverage.coveredByVolunteer,
              },
            ]
          : [],
      );
      const replacedIds = new Set(handoffs.map(({ from }) => from.id));
      const roster = new Map<string, Shift["volunteers"][number]>();
      const addToRoster = (
        volunteer: ReturnType<typeof buildVolunteer>,
        coveringFor?: ReturnType<typeof buildVolunteer>,
      ) =>
        roster.set(volunteer.id, {
          ...volunteer,
          ...(coveringFor && { coveringFor }),
          attendance: attendanceByShiftUser.get(
            `${row.shift.id}:${volunteer.id}`,
          ),
        });
      for (const id of plannedByShift.get(row.shift.id) ?? []) {
        const volunteer = volunteersById.get(id);
        if (volunteer && !replacedIds.has(id)) addToRoster(volunteer);
      }
      for (const { from, to } of handoffs) addToRoster(to, from);

      const instructors = instructorsByShift.get(row.shift.id) ?? [];

      return buildShift(
        row.shift,
        row.course,
        row.termPublished,
        scheduleTimeZone(row.rrule),
        cancelledByUser,
        instructors,
        Array.from(roster.values()),
        coverageForShift,
      );
    });
  }

  private async loadShiftModels(
    ...whereClauses: (SQL<unknown> | undefined)[]
  ): Promise<Shift[]> {
    whereClauses.push(
      ...publishedVisibilityConditions(this.currentSessionService.getUser()),
    );

    const rows: ShiftRow[] = await this.db
      .select({
        shift: shift,
        course: course,
        rrule: schedule.rrule,
        termPublished: term.published,
      })
      .from(shift)
      .innerJoin(schedule, eq(shift.scheduleId, schedule.id))
      .innerJoin(course, eq(shift.courseId, course.id))
      .innerJoin(term, eq(course.termId, term.id))
      .where(and(...whereClauses))
      .orderBy(shift.startAt);

    return this.hydrateShiftRows(rows);
  }

  async checkIn(
    shiftId: string,
    volunteerId: string,
  ): Promise<ShiftAttendanceSummary> {
    const session = this.currentSessionService.requireSession();
    const hasOverride = hasPermission({
      user: session.user,
      permission: { shifts: ["override-check-in"] },
    });

    return this.db.transaction(async (tx) => {
      // Serialize with coverage changes and the no-checkin fan-out snapshot.
      const [shiftRow] = await tx
        .select({
          startAt: shift.startAt,
          endAt: shift.endAt,
          canceled: shift.canceled,
        })
        .from(shift)
        .innerJoin(course, eq(shift.courseId, course.id))
        .innerJoin(term, eq(course.termId, term.id))
        .where(
          and(
            eq(shift.id, shiftId),
            ...publishedVisibilityConditions(
              this.currentSessionService.getUser(),
            ),
          ),
        )
        .for("no key update", { of: shift });

      if (!shiftRow) {
        throw new NeuronError(
          `Shift with id ${shiftId} was not found`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      if (shiftRow.canceled)
        throw new NeuronError(
          "Cannot check in to a cancelled shift",
          NeuronErrorCodes.BAD_REQUEST,
        );
      const roster = await getEffectiveShiftVolunteers(tx, shiftId, {
        activeOnly: false,
      });
      if (!roster.some(({ userId }) => userId === volunteerId)) {
        throw new NeuronError(
          "Volunteer is not assigned to this shift",
          NeuronErrorCodes.FORBIDDEN,
        );
      }

      const now = Temporal.Now.instant();
      const earliestOnTime = shiftRow.startAt.subtract({
        minutes: CHECK_IN.early,
      });
      const latestOnTime = shiftRow.startAt.add({
        minutes: CHECK_IN.lateAfter,
      });
      const latestLate = shiftRow.startAt.add({ minutes: CHECK_IN.close });

      const active = Temporal.Instant.compare(now, shiftRow.endAt) < 0;
      let attendanceStatus: AttendanceStatus;

      if (
        active &&
        Temporal.Instant.compare(now, earliestOnTime) >= 0 &&
        Temporal.Instant.compare(now, latestOnTime) <= 0
      ) {
        attendanceStatus = AttendanceStatus.present;
      } else if (
        active &&
        Temporal.Instant.compare(now, latestOnTime) > 0 &&
        Temporal.Instant.compare(now, latestLate) <= 0
      ) {
        attendanceStatus = AttendanceStatus.late;
      } else {
        if (!hasOverride) {
          throw new NeuronError(
            "Check-in is not allowed at this time",
            NeuronErrorCodes.FORBIDDEN,
          );
        }

        attendanceStatus = AttendanceStatus.excused;
      }

      const [attendance] = await tx
        .insert(shiftAttendance)
        .values({
          shiftId: shiftId,
          userId: volunteerId,
          status: attendanceStatus,
          checkedInAt: now,
        })
        .onConflictDoUpdate({
          target: [shiftAttendance.shiftId, shiftAttendance.userId],
          set: {
            status: attendanceStatus,
            checkedInAt: now,
          },
        })
        .returning({
          status: shiftAttendance.status,
          checkedInAt: shiftAttendance.checkedInAt,
          minutesWorked: shiftAttendance.minutesWorked,
        });

      return {
        shiftId,
        volunteerUserId: volunteerId,
        status: attendance?.status ?? attendanceStatus,
        checkedInAt: attendance?.checkedInAt ?? now,
        minutesWorked: attendance?.minutesWorked ?? undefined,
      };
    });
  }

  async listWindow(input: GetShiftsInput): Promise<{
    cursor: string;
    shifts: ListShiftView[];
    nextCursor: string;
    prevCursor: string;
  }> {
    const { cursor, date, publishedOnly, userId, courseId, scheduleId } = input;
    const {
      cursor: normalizedCursor,
      windowStart,
      windowEndExclusive,
      prevCursor,
      nextCursor,
    } = date
      ? this.resolveDayWindow(date)
      : this.resolveMonthWindow(cursor ?? "");

    const conditions: (SQL<unknown> | undefined)[] = [
      eq(shift.canceled, false),
      gte(shift.startAt, windowStart),
      lt(shift.startAt, windowEndExclusive),
    ];

    if (publishedOnly) {
      conditions.push(eq(term.published, true), eq(course.published, true));
    }

    if (courseId) {
      conditions.push(eq(shift.courseId, courseId));
    }

    if (scheduleId) {
      conditions.push(eq(shift.scheduleId, scheduleId));
    }

    const viewer = await this.getViewer(userId);

    if (viewer) {
      const canViewAll = hasPermission({
        role: viewer.role,
        permission: { shifts: ["view-all"] },
      });
      const canCheckIn = hasPermission({
        role: viewer.role,
        permission: { shifts: ["check-in"] },
      });

      if (!canViewAll && canCheckIn) {
        conditions.push(this.buildVolunteerVisibilityCondition(viewer.id));
      } else if (!canViewAll && !canCheckIn) {
        conditions.push(this.buildInstructorVisibilityCondition(viewer.id));
      }
    }

    const shiftModels = await this.loadShiftModels(...conditions);

    return {
      cursor: normalizedCursor,
      shifts: shiftModels.map((shiftModel) => {
        if (viewer) {
          const canViewAll = hasPermission({
            role: viewer.role,
            permission: { shifts: ["view-all"] },
          });
          const canCheckIn = hasPermission({
            role: viewer.role,
            permission: { shifts: ["check-in"] },
          });

          if (canViewAll) {
            return getListShiftWithRosterStatus(shiftModel);
          }
          if (canCheckIn) {
            return getListShiftWithPersonalStatus(shiftModel, viewer.id);
          }
        }

        return getListShift(shiftModel);
      }),
      nextCursor,
      prevCursor,
    };
  }

  async listAttendanceAlerts(
    now: Temporal.Instant = Temporal.Now.instant(),
    date?: string,
  ): Promise<AttendanceAlert[]> {
    const targetDate =
      date ?? now.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate().toString();
    const { windowStart, windowEndExclusive } =
      this.resolveDayWindow(targetDate);

    const shiftModels = await this.loadShiftModels(
      eq(term.published, true),
      eq(course.published, true),
      eq(shift.canceled, false),
      gte(shift.startAt, windowStart),
      lt(shift.startAt, windowEndExclusive),
      lte(shift.startAt, now),
    );

    return buildAttendanceAlerts(shiftModels, now);
  }

  async getShiftById(
    shiftId: string,
    userId: string,
  ): Promise<SingleShiftView> {
    const viewer = await this.getViewer(userId);

    const shiftModels = await this.loadShiftModels(eq(shift.id, shiftId));
    const shiftModel = shiftModels[0];

    if (!shiftModel || !viewer) {
      throw new NeuronError(
        `Shift with id ${shiftId} was not found`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    const canViewAll = hasPermission({
      role: viewer.role,
      permission: { shifts: ["view-all"] },
    });
    const canCheckIn = hasPermission({
      role: viewer.role,
      permission: { shifts: ["check-in"] },
    });

    if (canViewAll) {
      return getSingleShiftWithRosterContext(shiftModel);
    }
    const onRoster = isOnShiftRoster(shiftModel, viewer.id);
    const showCancellationDetails =
      onRoster ||
      shiftModel.coverageRequests.some(
        (request) =>
          request.status === CoverageStatus.cancelled &&
          request.requestingVolunteer.id === viewer.id,
      );
    const projectedShift = showCancellationDetails
      ? shiftModel
      : {
          ...shiftModel,
          cancelReason: undefined,
          cancelledByUser: undefined,
        };
    if (canCheckIn) {
      return getSingleShiftWithPersonalContext(projectedShift, viewer.id, {
        includeVolunteers: onRoster,
      });
    }
    return getSingleShift(projectedShift, { includeVolunteers: onRoster });
  }

  async getShiftsByIds(shiftIds: string[]): Promise<Shift[]> {
    if (shiftIds.length === 0) return [];
    return this.loadShiftModels(inArray(shift.id, shiftIds));
  }

  async createShift(
    input: CreateShiftParams,
    tx?: Transaction,
  ): Promise<string> {
    // A shift and its staff must be saved together.
    if (!tx) return this.db.transaction((tx) => this.createShift(input, tx));
    const [created] = await this.createShifts(input.scheduleId, [input], tx);
    if (created) return created;

    // A concurrent insert may only become visible in the next statement.
    // Reuse its ID without overwriting its staff, cancellation or other changes.
    const existing = await tx.query.shift.findFirst({
      columns: { id: true },
      where: and(
        eq(shift.scheduleId, input.scheduleId),
        eq(shift.date, input.date.toString()),
      ),
    });
    if (!existing) {
      throw new NeuronError(
        "Shift was deleted during creation.",
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
      );
    }
    return existing.id;
  }

  /**
   * Create a schedule's shifts with its current staff. Dates that already have a
   * shift are left alone. Returns the IDs of the new shifts only.
   */
  async createShifts(
    scheduleId: string,
    meetings: Omit<CreateShiftParams, "scheduleId">[],
    tx: Transaction,
  ): Promise<string[]> {
    if (!meetings.length) return [];
    const scheduleRow = await tx.query.schedule.findFirst({
      where: eq(schedule.id, scheduleId),
      columns: { courseId: true },
    });

    if (!scheduleRow) {
      throw new NeuronError(
        `Schedule with id ${scheduleId} was not found`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    const created = await tx
      .insert(shift)
      .values(
        meetings.map(({ date, startAt, endAt }) => ({
          courseId: scheduleRow.courseId,
          scheduleId,
          date: date.toString(),
          startAt,
          endAt,
        })),
      )
      .onConflictDoNothing({ target: [shift.scheduleId, shift.date] })
      .returning({ id: shift.id });
    const ids = created.map(({ id }) => id);
    if (ids.length) await this.assignScheduleStaff(tx, ids);
    return ids;
  }

  private async assignScheduleStaff(tx: Transaction, shiftIds: string[]) {
    await tx
      .insert(volunteerToShift)
      .select(
        tx
          .select({
            volunteerUserId: volunteerToSchedule.volunteerUserId,
            shiftId: shift.id,
          })
          .from(shift)
          .innerJoin(
            volunteerToSchedule,
            eq(volunteerToSchedule.scheduleId, shift.scheduleId),
          )
          .where(inArray(shift.id, shiftIds)),
      )
      .onConflictDoNothing();
    await tx
      .insert(instructorToShift)
      .select(
        tx
          .select({
            instructorUserId: instructorToSchedule.instructorUserId,
            shiftId: shift.id,
          })
          .from(shift)
          .innerJoin(
            instructorToSchedule,
            eq(instructorToSchedule.scheduleId, shift.scheduleId),
          )
          .where(inArray(shift.id, shiftIds)),
      )
      .onConflictDoNothing();
  }

  /**
   * Copy a schedule's edited staff to its live shifts that have yet to start,
   * except that a removed volunteer stays on a shift they already checked in to.
   */
  async syncUpcomingStaff(scheduleId: string, tx: Transaction): Promise<void> {
    const locked = await tx
      .select({ id: shift.id, startAt: shift.startAt })
      .from(shift)
      .where(
        and(
          eq(shift.scheduleId, scheduleId),
          eq(shift.canceled, false),
          gt(shift.startAt, Temporal.Now.instant()),
        ),
      )
      .orderBy(shift.id)
      .for("no key update");
    // A shift can start while we wait for its lock.
    const lockedAt = Temporal.Now.instant();
    const shiftIds = locked
      .filter((row) => Temporal.Instant.compare(row.startAt, lockedAt) > 0)
      .map(({ id }) => id);
    if (!shiftIds.length) return;

    // Check-in and coverage take the same shift lock. Read attendance in a new
    // statement so a check-in that committed while we waited is seen.
    const removed = await tx
      .delete(volunteerToShift)
      .where(
        and(
          inArray(volunteerToShift.shiftId, shiftIds),
          notInArray(
            volunteerToShift.volunteerUserId,
            tx
              .select({ id: volunteerToSchedule.volunteerUserId })
              .from(volunteerToSchedule)
              .where(eq(volunteerToSchedule.scheduleId, scheduleId)),
          ),
          notExists(
            tx
              .select({ one: sql`1` })
              .from(shiftAttendance)
              .where(
                and(
                  eq(shiftAttendance.shiftId, volunteerToShift.shiftId),
                  eq(shiftAttendance.userId, volunteerToShift.volunteerUserId),
                ),
              ),
          ),
        ),
      )
      .returning();
    // Filling a request from someone who left would add an extra volunteer. The
    // new version also stops notices already queued for it.
    if (removed.length)
      await tx
        .update(coverageRequest)
        .set({
          status: CoverageStatus.withdrawn,
          version: sql`${coverageRequest.version} + 1`,
        })
        .where(
          and(
            eq(coverageRequest.status, CoverageStatus.open),
            // Match pairs. They may still be on another of these shifts.
            inArray(
              sql`(${coverageRequest.shiftId}, ${coverageRequest.requestingVolunteerUserId})`,
              removed.map(
                (row) => sql`(${row.shiftId}, ${row.volunteerUserId})`,
              ),
            ),
          ),
        );
    await tx
      .delete(instructorToShift)
      .where(
        and(
          inArray(instructorToShift.shiftId, shiftIds),
          notInArray(
            instructorToShift.instructorUserId,
            tx
              .select({ id: instructorToSchedule.instructorUserId })
              .from(instructorToSchedule)
              .where(eq(instructorToSchedule.scheduleId, scheduleId)),
          ),
        ),
      );
    await this.assignScheduleStaff(tx, shiftIds);
  }

  /**
   * Gives locked shifts that haven't started another time on the same day. Staff
   * hear about their schedule's new time once. Someone covering a single shift
   * isn't on the schedule, so each of those gets a notice of its own.
   */
  async moveShifts(moves: ShiftMove[], tx: Transaction): Promise<void> {
    if (!moves.length) return;
    for (const { id, startAt, endAt } of moves)
      await tx.update(shift).set({ startAt, endAt }).where(eq(shift.id, id));

    const covered = await tx
      .select({
        shiftId: shift.id,
        coverageRequestId: coverageRequest.id,
        coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
        className: course.name,
      })
      .from(coverageRequest)
      .innerJoin(shift, eq(shift.id, coverageRequest.shiftId))
      .innerJoin(course, eq(course.id, shift.courseId))
      .innerJoin(term, eq(term.id, course.termId))
      .where(
        and(
          inArray(
            coverageRequest.shiftId,
            moves.map(({ id }) => id),
          ),
          eq(coverageRequest.status, CoverageStatus.resolved),
          eq(term.published, true),
        ),
      );
    const byShift = toMap(moves);
    for (const { coveredByVolunteerUserId, ...request } of covered) {
      if (!coveredByVolunteerUserId) continue;
      const { id: _id, ...times } = byShift.get(request.shiftId)!;
      await this.notificationEventService.notifyShiftMoved(
        {
          ...request,
          ...times,
          coveredByVolunteerUserId,
          movedByUserId: this.currentSessionService.getUserId(),
        },
        tx,
      );
    }
  }

  async updateCancellationReason({ shiftId, cancelReason }: CancelShiftInput) {
    const [updated] = await this.db
      .update(shift)
      .set({ cancelReason: cancelReason.trim() || null })
      .where(and(eq(shift.id, shiftId), eq(shift.canceled, true)))
      .returning({ id: shift.id });

    if (!updated) {
      throw new NeuronError(
        "Only cancelled shifts can have a cancellation reason.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }
  }

  async cancelShift(
    { shiftId, cancelReason }: CancelShiftInput,
    outerTx?: Transaction,
    batch?: ScheduleNotice,
  ): Promise<void> {
    const run = async (tx: Transaction) => {
      const [shiftRow] = await tx
        .select({
          id: shift.id,
          courseId: shift.courseId,
          scheduleId: shift.scheduleId,
          startAt: shift.startAt,
          canceled: shift.canceled,
        })
        .from(shift)
        .where(eq(shift.id, shiftId))
        .for("update");

      if (!shiftRow) {
        throw new NeuronError(
          `Shift with id ${shiftId} was not found`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      if (shiftRow.canceled) {
        return;
      }

      const now = Temporal.Now.instant();
      if (Temporal.Instant.compare(shiftRow.startAt, now) <= 0) {
        throw new NeuronError(
          "Cannot cancel a shift that has already started",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const [courseRow] = await tx
        .select({ name: course.name, visible: term.published })
        .from(course)
        .innerJoin(term, eq(course.termId, term.id))
        .where(eq(course.id, shiftRow.courseId))
        .limit(1);

      if (!courseRow) {
        throw new NeuronError(
          `Course with id ${shiftRow.courseId} was not found`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      const currentUserId = this.currentSessionService.getUserId();

      const [updated] = await tx
        .update(shift)
        .set({
          canceled: true,
          cancelledByUserId: currentUserId ?? null,
          canceledAt: now,
          cancelReason: cancelReason.trim() || null,
        })
        .where(eq(shift.id, shiftId))
        .returning({ id: shift.id });

      if (!updated) {
        throw new NeuronError(
          "Couldn't cancel the shift. Try again.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      // The shift lock also serializes coverage and attendance writers. Retain
      // both sides of a filled request and invalidate queued versioned jobs.
      const closed = await tx
        .update(coverageRequest)
        .set({
          status: CoverageStatus.cancelled,
          version: sql`${coverageRequest.version} + 1`,
        })
        .where(
          and(
            eq(coverageRequest.shiftId, shiftId),
            inArray(coverageRequest.status, [
              CoverageStatus.open,
              CoverageStatus.resolved,
            ]),
          ),
        )
        .returning({
          requester: coverageRequest.requestingVolunteerUserId,
          coverer: coverageRequest.coveredByVolunteerUserId,
        });

      // Save & publish can make this term visible before a worker reads it.
      if (!courseRow.visible) return;
      const attendance = await tx
        .select({ userId: shiftAttendance.userId })
        .from(shiftAttendance)
        .where(eq(shiftAttendance.shiftId, shiftId));
      const participants = new Set(attendance.map((row) => row.userId));
      for (const request of closed) {
        participants.add(request.requester);
        if (request.coverer) participants.add(request.coverer);
      }
      if (batch === "included" && !participants.size) return;
      const currentUser = this.currentSessionService.getUser();
      await this.notificationEventService.notifyShiftCancelled(
        {
          shiftId,
          scheduleId: shiftRow.scheduleId,
          batch,
          participants: [...participants],
          coverageCancelled: closed.length > 0,
          className: courseRow.name,
          shiftStartAt: shiftRow.startAt,
          cancelReason: cancelReason.trim(),
          cancelledByUserId: currentUserId,
          cancelledByName: currentUser
            ? `${currentUser.name} ${currentUser.lastName}`
            : "System",
        },
        tx,
      );
    };

    if (outerTx) {
      await run(outerTx);
    } else {
      await this.db.transaction(run);
    }
  }

  async assertValidShift(
    volunteerId: string,
    shiftId: string,
    tx?: Transaction,
  ): Promise<void> {
    const db = tx ?? this.db;
    const query = db
      .select({
        shiftId: shift.id,
        startAt: shift.startAt,
        canceled: shift.canceled,
      })
      .from(shift)
      .innerJoin(course, eq(shift.courseId, course.id))
      .innerJoin(term, eq(course.termId, term.id))
      .where(
        and(
          eq(shift.id, shiftId),
          ...publishedVisibilityConditions(
            this.currentSessionService.getUser(),
          ),
        ),
      )
      .limit(1);
    const [shiftRow] = await (tx ? query.for("update", { of: shift }) : query);
    // A staffing edit can commit while we wait for the shift. Read after it.
    const [planned] = await db
      .select({ shiftId: volunteerToShift.shiftId })
      .from(volunteerToShift)
      .where(
        and(
          eq(volunteerToShift.shiftId, shiftId),
          eq(volunteerToShift.volunteerUserId, volunteerId),
        ),
      )
      .limit(1);

    if (!shiftRow || !planned) {
      throw new NeuronError(
        `Could not find a shift with id ${shiftId} assigned to volunteer with id ${volunteerId}.`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    if (
      Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
    ) {
      throw new NeuronError(
        "Coverage request can not be created for a past shift.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    if (shiftRow.canceled) {
      throw new NeuronError(
        "Cannot create a coverage request for a canceled shift.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const [checkedIn] = await requesterAttendanceQuery(
      db,
      shiftId,
      volunteerId,
    ).limit(1);
    if (checkedIn)
      throw new NeuronError(
        "You already checked in to this shift.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    const [replacement] = await db
      .select({ id: coverageRequest.id })
      .from(coverageRequest)
      .where(
        and(
          eq(coverageRequest.shiftId, shiftId),
          eq(coverageRequest.status, CoverageStatus.resolved),
          eq(coverageRequest.coveredByVolunteerUserId, volunteerId),
        ),
      )
      .limit(1);
    if (replacement)
      throw new NeuronError(
        "You cannot request coverage for a shift you took.",
        NeuronErrorCodes.BAD_REQUEST,
      );
  }

  private resolveDayWindow(date: string): {
    cursor: string;
    windowStart: Temporal.Instant;
    windowEndExclusive: Temporal.Instant;
    prevCursor: string;
    nextCursor: string;
  } {
    let day: Temporal.PlainDate;
    try {
      day = Temporal.PlainDate.from(date);
    } catch {
      throw new NeuronError(
        "Date must be in YYYY-MM-DD format",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const dayStart = day.toZonedDateTime(NEURON_TIMEZONE);
    const nextDay = day.add({ days: 1 });
    const prevDay = day.subtract({ days: 1 });

    return {
      cursor: day.toString(),
      windowStart: dayStart.toInstant(),
      windowEndExclusive: nextDay.toZonedDateTime(NEURON_TIMEZONE).toInstant(),
      prevCursor: prevDay.toString(),
      nextCursor: nextDay.toString(),
    };
  }

  private resolveMonthWindow(cursor: string): {
    cursor: string;
    windowStart: Temporal.Instant;
    windowEndExclusive: Temporal.Instant;
    prevCursor: string;
    nextCursor: string;
  } {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cursor)) {
      throw new NeuronError(
        "Cursor must be in YYYY-MM format",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const { start, endExclusive } = shiftMonthWindow(cursor);

    return {
      cursor,
      windowStart: start,
      windowEndExclusive: endExclusive,
      prevCursor: offsetShiftMonth(cursor, -1),
      nextCursor: offsetShiftMonth(cursor, 1),
    };
  }
}
