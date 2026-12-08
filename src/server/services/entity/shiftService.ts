import { getEffectiveShiftVolunteers } from "./shiftRoster";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { formatDate } from "@/lib/constants";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { CoverageStatus } from "@/models/api/coverage";
import type {
  CancelShiftInput,
  CreateShiftInput,
  GetShiftsInput,
  ShiftIdInput,
} from "@/models/api/shift";
import { AttendanceStatus, Role } from "@/models/interfaces";
import {
  buildShift,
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
import type { INotificationEventService } from "@/server/services/notificationEventService";
import type { IJobService } from "@/server/services/jobService";
import { term } from "@/server/db/schema/course";
import {
  and,
  asc,
  eq,
  exists,
  getViewSelectedFields,
  gte,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

type ShiftRow = {
  shift: ShiftDB;
  course: CourseDB;
  schedule: ScheduleDB;
};

type ListShiftView =
  | ListShift
  | ListShiftWithPersonalStatus
  | ListShiftWithRosterStatus;

type SingleShiftView =
  | SingleShift
  | SingleShiftWithPersonalContext
  | SingleShiftWithRosterContext;

const coverageStatusPriority = {
  [CoverageStatus.open]: 0,
  [CoverageStatus.resolved]: 1,
  [CoverageStatus.withdrawn]: 2,
} as const;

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
  getShiftById(shiftId: string, userId: string): Promise<SingleShiftView>;
  getShiftsByIds(shiftIds: string[]): Promise<Shift[]>;
  createShift(input: CreateShiftInput, tx?: Transaction): Promise<string>;
  deleteShift(input: ShiftIdInput): Promise<void>;
  cancelClassShiftJobs(classIds: string[], tx: Transaction): Promise<void>;
  cancelShift(input: CancelShiftInput): Promise<void>;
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
  private readonly jobService: IJobService;

  constructor({
    db,
    currentSessionService,
    notificationEventService,
    jobService,
  }: {
    db: Drizzle;
    currentSessionService: ICurrentSessionService;
    notificationEventService: INotificationEventService;
    jobService: IJobService;
  }) {
    this.db = db;
    this.currentSessionService = currentSessionService;
    this.notificationEventService = notificationEventService;
    this.jobService = jobService;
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
        checkedInAt: Date | null;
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
          coverage.status !== CoverageStatus.resolved ||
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
        cancelledByUser,
        instructors,
        Array.from(roster.values()),
        coverageForShift,
      );
    });
  }

  private canSeeUnpublishedTerms(): boolean {
    const user = this.currentSessionService.getUser();
    if (!user) return false;
    return hasPermission({
      user,
      permission: { terms: ["view-unpublished"] },
    });
  }

  private async loadShiftModels(
    ...whereClauses: (SQL<unknown> | undefined)[]
  ): Promise<Shift[]> {
    if (!this.canSeeUnpublishedTerms()) {
      whereClauses.push(eq(term.published, true));
    }

    const rows: ShiftRow[] = await this.db
      .select({
        shift: shift,
        course: course,
        schedule: schedule,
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
        .select({ startAt: shift.startAt, scheduleId: shift.scheduleId })
        .from(shift)
        .innerJoin(course, eq(shift.courseId, course.id))
        .innerJoin(term, eq(course.termId, term.id))
        .where(
          and(
            eq(shift.id, shiftId),
            this.canSeeUnpublishedTerms()
              ? undefined
              : eq(term.published, true),
          ),
        )
        .for("no key update", { of: shift });

      if (!shiftRow) {
        throw new NeuronError(
          `Shift with id ${shiftId} was not found`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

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

      const now = new Date();
      const checkInTime = now.getTime();
      const shiftStart = shiftRow.startAt.getTime();
      const fifteenMinutes = 15 * 60 * 1000;
      const thirtyMinutes = 30 * 60 * 1000;

      const earliestOnTime = shiftStart - fifteenMinutes;
      const latestOnTime = shiftStart + fifteenMinutes;
      const latestLate = shiftStart + thirtyMinutes;

      let attendanceStatus: AttendanceStatus;

      if (checkInTime >= earliestOnTime && checkInTime <= latestOnTime) {
        attendanceStatus = AttendanceStatus.present;
      } else if (checkInTime > latestOnTime && checkInTime <= latestLate) {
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
    const { cursor, userId, courseId, scheduleId } = input;
    const {
      cursor: normalizedCursor,
      windowStart,
      windowEnd,
      prevCursor,
      nextCursor,
    } = this.resolveMonthWindow(cursor);

    const conditions: (SQL<unknown> | undefined)[] = [
      gte(shift.startAt, windowStart),
      lte(shift.startAt, windowEnd),
    ];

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

  async getShiftById(
    shiftId: string,
    userId: string,
  ): Promise<SingleShiftView> {
    const viewer = await this.getViewer(userId);

    const shiftModels = await this.loadShiftModels(eq(shift.id, shiftId));
    const shiftModel = shiftModels[0];

    if (!shiftModel) {
      throw new NeuronError(
        `Shift with id ${shiftId} was not found`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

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
        return getSingleShiftWithRosterContext(shiftModel);
      }
      if (canCheckIn) {
        return getSingleShiftWithPersonalContext(shiftModel, viewer.id);
      }
    }

    return getSingleShift(shiftModel);
  }

  async getShiftsByIds(shiftIds: string[]): Promise<Shift[]> {
    if (shiftIds.length === 0) return [];
    return this.loadShiftModels(inArray(shift.id, shiftIds));
  }

  async createShift(
    input: CreateShiftInput,
    tx?: Transaction,
  ): Promise<string> {
    if (tx) {
      return this.createShiftInTransaction(input, tx);
    }
    return this.db.transaction((newTx) =>
      this.createShiftInTransaction(input, newTx),
    );
  }

  private async createShiftInTransaction(
    input: CreateShiftInput,
    tx: Transaction,
  ): Promise<string> {
    const scheduleRow = await tx.query.schedule.findFirst({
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

    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);

    const [row] = await tx
      .insert(shift)
      .values({
        courseId: scheduleRow.courseId,
        scheduleId: input.scheduleId,
        date: input.date,
        startAt,
        endAt,
      })
      .returning({ id: shift.id });

    const shiftId = row!.id;
    const now = new Date();

    // Schedule shift reminder (1 hour before start) atomically with shift creation.
    const reminderAt = new Date(startAt.getTime() - 60 * 60 * 1000);
    if (reminderAt > now) {
      await this.jobService.run(
        "jobs.check-shift-notifications",
        { shiftId, checkType: "reminder" },
        {
          transaction: tx,
          startAfter: reminderAt,
          singletonKey: `reminder:${shiftId}`,
          idempotencyKey: `reminder:${shiftId}`,
        },
      );
    }

    // Schedule no-checkin check (at shift end) atomically with shift creation.
    if (endAt > now) {
      await this.jobService.run(
        "jobs.check-shift-notifications",
        { shiftId, checkType: "no-checkin" },
        {
          transaction: tx,
          startAfter: endAt,
          singletonKey: `no-checkin:${shiftId}`,
          idempotencyKey: `no-checkin:${shiftId}`,
        },
      );
    }

    return shiftId;
  }

  async deleteShift(input: ShiftIdInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: shift.id })
        .from(shift)
        .where(eq(shift.id, input.shiftId))
        .for("update");

      if (!existing) {
        throw new NeuronError(
          `Shift with id ${input.shiftId} was not found`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      await this.cancelShiftNotifications(input.shiftId, tx);
      await this.cancelShiftCancellationNotice(input.shiftId, tx);
      await tx.delete(shift).where(eq(shift.id, input.shiftId));
    });
  }

  async cancelShift({
    shiftId,
    cancelReason,
  }: CancelShiftInput): Promise<void> {
    await this.db.transaction(async (tx) => {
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

      if (shiftRow.startAt <= new Date()) {
        throw new NeuronError(
          "Cannot cancel a shift that has already started",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const [courseRow] = await tx
        .select({ name: course.name })
        .from(course)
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
          canceledAt: new Date(),
          cancelReason,
        })
        .where(eq(shift.id, shiftId))
        .returning({ id: shift.id });

      if (!updated) {
        throw new NeuronError(
          `Failed to cancel shift with id ${shiftId}`,
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      await this.cancelShiftNotifications(shiftId, tx);

      const currentUser = this.currentSessionService.getUser();
      await this.notificationEventService.notifyShiftCancelled(
        {
          shiftId,
          className: courseRow.name,
          shiftDate: formatDate(shiftRow.startAt),
          cancelReason,
          cancelledByUserId: currentUserId,
          cancelledByName: currentUser
            ? `${currentUser.name} ${currentUser.lastName}`
            : "System",
        },
        tx,
      );
    });
  }

  private async cancelShiftNotifications(shiftId: string, tx: Transaction) {
    for (const checkType of ["reminder", "no-checkin"]) {
      await this.jobService.cancelPending(
        "jobs.check-shift-notifications",
        `${checkType}:${shiftId}`,
        { transaction: tx },
      );
    }
    await this.notificationEventService.cancelShiftCheckNotifications(
      shiftId,
      tx,
    );
    const requests = await tx
      .select({ id: coverageRequest.id, status: coverageRequest.status })
      .from(coverageRequest)
      .where(
        and(
          eq(coverageRequest.shiftId, shiftId),
          inArray(coverageRequest.status, [
            CoverageStatus.open,
            CoverageStatus.resolved,
          ]),
        ),
      );
    for (const request of requests) {
      await this.notificationEventService.cancelCoverageRequested(
        request.id,
        tx,
      );
      if (request.status === CoverageStatus.resolved) {
        await this.notificationEventService.cancelCoverageFilled(
          request.id,
          tx,
        );
      }
    }
  }

  // Parent rows are locked by the caller so no shift can be added during deletion.
  private async cancelShiftCancellationNotice(
    shiftId: string,
    tx: Transaction,
  ) {
    for (const name of [
      "jobs.process-notification",
      "jobs.send-email",
    ] as const) {
      await this.jobService.cancelPending(name, `shift-cancelled-${shiftId}`, {
        transaction: tx,
      });
    }
  }

  async cancelClassShiftJobs(
    classIds: string[],
    tx: Transaction,
  ): Promise<void> {
    if (classIds.length === 0) return;
    const shifts = await tx
      .select({ id: shift.id })
      .from(shift)
      .where(inArray(shift.courseId, classIds))
      .orderBy(asc(shift.id))
      .for("update");
    for (const { id } of shifts) {
      await this.cancelShiftNotifications(id, tx);
      await this.cancelShiftCancellationNotice(id, tx);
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
      .innerJoin(
        volunteerToSchedule,
        eq(shift.scheduleId, volunteerToSchedule.scheduleId),
      )
      .where(
        and(
          eq(shift.id, shiftId),
          eq(volunteerToSchedule.volunteerUserId, volunteerId),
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

    if (shiftRow.startAt <= new Date()) {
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
  }

  private formatCursor(date: Date): string {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    return `${year.toString().padStart(4, "0")}-${month
      .toString()
      .padStart(2, "0")}`;
  }

  private resolveMonthWindow(cursor: string): {
    cursor: string;
    windowStart: Date;
    windowEnd: Date;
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

    const year = Number(match[1]);
    const month = Number(match[2]);
    const normalizedCursor = `${year.toString().padStart(4, "0")}-${month
      .toString()
      .padStart(2, "0")}`;

    const windowStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const windowEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    const prevMonth = new Date(Date.UTC(year, month - 1, 1));
    prevMonth.setUTCMonth(prevMonth.getUTCMonth() - 1);
    const nextMonth = new Date(Date.UTC(year, month - 1, 1));
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);

    return {
      cursor: normalizedCursor,
      windowStart,
      windowEnd,
      prevCursor: this.formatCursor(prevMonth),
      nextCursor: this.formatCursor(nextMonth),
    };
  }
}
