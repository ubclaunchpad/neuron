import {
  getEffectiveShiftVolunteers,
  isOnShiftRoster,
  publishedVisibilityConditions,
} from "./shiftQueries";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatDate, formatTime } from "@/server/lib/temporal";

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
  type ScheduleDB,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import {
  coverageRequest,
  shift,
  shiftAttendance,
  type ShiftDB,
} from "@/server/db/schema/shift";
import {
  instructorUserView,
  user,
  volunteerUserView,
} from "@/server/db/schema/user";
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
  getViewSelectedFields,
  gte,
  inArray,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { requesterAttendanceQuery } from "./coverageQueries";

type ShiftRow = {
  shift: ShiftDB;
  course: CourseDB;
  schedule: ScheduleDB;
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
          .from(volunteerToSchedule)
          .where(
            and(
              eq(volunteerToSchedule.scheduleId, shift.scheduleId),
              eq(volunteerToSchedule.volunteerUserId, userId),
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
        .from(instructorToSchedule)
        .where(
          and(
            eq(instructorToSchedule.scheduleId, shift.scheduleId),
            eq(instructorToSchedule.instructorUserId, userId),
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
    const scheduleIds = [...new Set(rows.map((s) => s.schedule.id))];
    const cancelledByUserIds = [
      ...new Set(
        rows
          .map((row) => row.shift.cancelledByUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    // Pull the latest roster assignments per schedule to avoid per-row queries.
    const volunteerAssignments = await this.db
      .select({
        scheduleId: volunteerToSchedule.scheduleId,
        volunteer: getViewSelectedFields(volunteerUserView),
      })
      .from(volunteerToSchedule)
      .innerJoin(
        volunteerUserView,
        eq(volunteerToSchedule.volunteerUserId, volunteerUserView.id),
      )
      .where(inArray(volunteerToSchedule.scheduleId, scheduleIds));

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

    const instructorRecords = await this.db
      .select({
        scheduleId: instructorToSchedule.scheduleId,
        instructor: getViewSelectedFields(instructorUserView),
      })
      .from(instructorToSchedule)
      .innerJoin(
        instructorUserView,
        eq(instructorToSchedule.instructorUserId, instructorUserView.id),
      )
      .where(inArray(instructorToSchedule.scheduleId, scheduleIds));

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

    // Build reusable maps so we can merge roster, attendance, and coverage data.
    const volunteersById = new Map<string, ReturnType<typeof buildVolunteer>>();
    const volunteersBySchedule = new Map<string, string[]>();
    for (const record of volunteerAssignments) {
      const volunteerModel = buildVolunteer(record.volunteer);
      volunteersById.set(volunteerModel.id, volunteerModel);
      const scheduleVolunteers =
        volunteersBySchedule.get(record.scheduleId) ?? [];
      scheduleVolunteers.push(volunteerModel.id);
      volunteersBySchedule.set(record.scheduleId, scheduleVolunteers);
    }

    // Coverage requests may reference volunteers not on the base schedule roster.
    const coverageVolunteerIds = new Set<string>();
    for (const record of coverageRecords) {
      coverageVolunteerIds.add(record.requestingVolunteerUserId);
      if (record.coveredByVolunteerUserId) {
        coverageVolunteerIds.add(record.coveredByVolunteerUserId);
      }
    }

    // Attendance rows similarly reference volunteers; capture everyone involved.
    const attendanceVolunteerIds = new Set(
      attendanceRecords.map((attendance) => attendance.userId),
    );

    const missingVolunteerIds = Array.from(
      new Set([...coverageVolunteerIds, ...attendanceVolunteerIds]),
    ).filter((id) => !volunteersById.has(id));

    if (missingVolunteerIds.length > 0) {
      const extraVolunteerRows = await this.db
        .select({
          volunteer: getViewSelectedFields(volunteerUserView),
        })
        .from(volunteerUserView)
        .where(inArray(volunteerUserView.id, missingVolunteerIds));

      for (const row of extraVolunteerRows) {
        const volunteerModel = buildVolunteer(row.volunteer);
        volunteersById.set(volunteerModel.id, volunteerModel);
      }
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

    const instructorsBySchedule = new Map<
      string,
      ReturnType<typeof buildUser>[]
    >();
    for (const record of instructorRecords) {
      const instructorsForSchedule =
        instructorsBySchedule.get(record.scheduleId) ?? [];
      instructorsForSchedule.push(buildUser(record.instructor));
      instructorsBySchedule.set(record.scheduleId, instructorsForSchedule);
    }

    return rows.map((row) => {
      // Start with the roster that comes directly from the schedule assignment.
      const baseVolunteerIds = volunteersBySchedule.get(row.schedule.id) ?? [];
      const coverageForShift = sortCoverageRequestsByStatus(
        coverageByShift.get(row.shift.id) ?? [],
      );
      const cancelledByUser = row.shift.cancelledByUserId
        ? cancelledByUsersById.get(row.shift.cancelledByUserId)
        : undefined;

      // Track volunteers by id so coverage replacements can override originals.
      const roster = new Map<string, Shift["volunteers"][number]>();

      for (const volunteerId of baseVolunteerIds) {
        const volunteer = volunteersById.get(volunteerId);
        if (!volunteer) continue;

        const attendance =
          attendanceByShiftUser.get(`${row.shift.id}:${volunteer.id}`) ??
          undefined;
        roster.set(volunteer.id, {
          ...volunteer,
          attendance,
        });
      }

      for (const coverage of coverageForShift) {
        if (
          (coverage.status !== CoverageStatus.resolved &&
            !(
              row.shift.canceled && coverage.status === CoverageStatus.cancelled
            )) ||
          !coverage.coveredByVolunteer
        ) {
          continue;
        }

        roster.delete(coverage.requestingVolunteer.id);

        const attendance =
          attendanceByShiftUser.get(
            `${row.shift.id}:${coverage.coveredByVolunteer.id}`,
          ) ?? undefined;
        const existing = roster.get(coverage.coveredByVolunteer.id);

        roster.set(coverage.coveredByVolunteer.id, {
          ...(existing ?? coverage.coveredByVolunteer),
          coveringFor: coverage.requestingVolunteer,
          attendance: attendance ?? existing?.attendance,
        });
      }

      const instructors = instructorsBySchedule.get(row.schedule.id) ?? [];

      return buildShift(
        row.shift,
        row.course,
        row.termPublished,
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
        schedule: schedule,
        termPublished: term.published,
      })
      .from(shift)
      .innerJoin(course, eq(shift.courseId, course.id))
      .innerJoin(schedule, eq(shift.scheduleId, schedule.id))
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
          scheduleId: shift.scheduleId,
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
      const roster = await getEffectiveShiftVolunteers(
        tx,
        shiftRow.scheduleId,
        shiftId,
        { activeOnly: false },
      );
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
    const executor = tx ?? this.db;
    const scheduleRow = await executor.query.schedule.findFirst({
      where: eq(schedule.id, input.scheduleId),
      columns: {
        id: true,
        courseId: true,
      },
    });

    if (!scheduleRow) {
      throw new NeuronError(
        `Schedule with id ${input.scheduleId} was not found`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    const date = input.date.toString();
    const [row] = await executor
      .insert(shift)
      .values({
        courseId: scheduleRow.courseId,
        scheduleId: input.scheduleId,
        date,
        startAt: input.startAt,
        endAt: input.endAt,
      })
      .onConflictDoNothing({ target: [shift.scheduleId, shift.date] })
      .returning({ id: shift.id });
    if (row) return row.id;

    // A concurrent insert may only become visible in the next statement.
    // Reuse its ID without overwriting cancellations or other shift changes.
    const existing = await executor.query.shift.findFirst({
      columns: { id: true },
      where: and(eq(shift.scheduleId, input.scheduleId), eq(shift.date, date)),
    });
    if (!existing) {
      throw new NeuronError(
        "Shift was deleted during creation.",
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
      );
    }
    return existing.id;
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
          batch,
          participants: [...participants],
          coverageCancelled: closed.length > 0,
          className: courseRow.name,
          shiftDate: `${formatDate(shiftRow.startAt)} at ${formatTime(shiftRow.startAt)} (Vancouver)`,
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
      .innerJoin(
        volunteerToSchedule,
        eq(shift.scheduleId, volunteerToSchedule.scheduleId),
      )
      .where(
        and(
          eq(shift.id, shiftId),
          eq(volunteerToSchedule.volunteerUserId, volunteerId),
          ...publishedVisibilityConditions(
            this.currentSessionService.getUser(),
          ),
        ),
      )
      .limit(1);
    const [shiftRow] = await (tx ? query.for("update", { of: shift }) : query);

    if (!shiftRow) {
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
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(cursor);
    if (!match) {
      throw new NeuronError(
        "Cursor must be in YYYY-MM format",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const yearMonth = Temporal.PlainYearMonth.from({
      year: Number(match[1]),
      month: Number(match[2]),
    });
    const nextMonth = yearMonth.add({ months: 1 });

    return {
      cursor: yearMonth.toString(),
      windowStart: yearMonth
        .toPlainDate({ day: 1 })
        .toZonedDateTime("UTC")
        .toInstant(),
      windowEndExclusive: nextMonth
        .toPlainDate({ day: 1 })
        .toZonedDateTime("UTC")
        .toInstant(),
      prevCursor: yearMonth.subtract({ months: 1 }).toString(),
      nextCursor: nextMonth.toString(),
    };
  }
}
