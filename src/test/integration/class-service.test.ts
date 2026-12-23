import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { UpdateClass } from "@/models/api/class";
import { UpdateTermInput } from "@/models/api/term";
import { asValue } from "awilix";
import { randomUUID } from "crypto";
import { readFileSync } from "node:fs";
import { MigrationsFolder } from "@/server/db/migration-config";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  user,
  volunteer,
  term,
  course,
  schedule,
  shift,
  shiftAttendance,
  coverageRequest,
  notification,
} from "@/server/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Transaction } from "@/server/db";
import * as schema from "@/server/db/schema";
import { env } from "@/env";
import type { IClassService } from "@/server/services/entity/classService";
import type { ITermService } from "@/server/services/entity/termService";
import { JobService, type IJobService } from "@/server/services/jobService";
import {
  DELETE_IMAGE_JOB_NAME,
  deleteImageJob,
} from "@/server/jobs/definitions/delete-image.job";
import { NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME } from "@/server/jobs/definitions/notify-schedule-assignment.job";
import { jobsByName } from "@/server/jobs/registry";
import type { MockImageService } from "../mocks/mock-image-service";
import type { MockJobService } from "../mocks/mock-job-service";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

const occurrenceMigration = readFileSync(
  `${MigrationsFolder}/0014_add_unique_shift_occurrence.sql`,
  "utf8",
).split("--> statement-breakpoint");

// The test pool has one connection. Hold an uncommitted write on a second
// connection until Postgres confirms the service is waiting on it.
async function raceWithWrite<T>(
  write: (tx: Transaction) => Promise<T>,
  run: () => Promise<T>,
) {
  const connection = postgres(env.DATABASE_URL, { max: 1 });
  try {
    const { first, pending } = await drizzle(connection, {
      schema,
    }).transaction(async (tx) => {
      const first = await write(tx);
      const pending = Promise.allSettled([run()]);
      await vi.waitFor(async () => {
        const [row] = await tx.execute<{ blocked: boolean }>(
          sql`SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity
              WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
            ) AS blocked`,
        );
        expect(row?.blocked).toBe(true);
      });
      return { first, pending };
    });
    const [second] = await pending;
    if (second.status === "rejected") throw second.reason;
    return [first, second.value] as const;
  } finally {
    await connection.end();
  }
}

describe("ClassService", () => {
  let scope: ITestServiceScope;
  let termService: ITermService;
  let classService: IClassService;
  let mockImageService: MockImageService;
  let mockJobService: MockJobService;

  let createdUserIds: string[] = [];
  let createdTermIds: string[] = [];
  let createdClassIds: string[] = [];

  let volunteerId: string;
  let instructorId: string;

  beforeEach(() => {
    scope = createTestScope();
    scope.mockSession.setAsAdmin();
    termService = scope.resolve<ITermService>("termService");
    classService = scope.resolve<IClassService>("classService");
    mockImageService = scope.resolve<MockImageService>("imageService");
    mockJobService = scope.resolve<MockJobService>("jobService");
  });

  beforeEach(async () => {
    volunteerId = randomUUID();
    instructorId = randomUUID();

    await scope.db.insert(user).values([
      {
        id: volunteerId,
        name: "Vol",
        lastName: "One",
        email: `vol-${Date.now()}-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: instructorId,
        name: "Inst",
        lastName: "One",
        email: `inst-${Date.now()}-${randomUUID()}@test.com`,
        role: "instructor",
        status: "active",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    createdUserIds.push(volunteerId, instructorId);

    await scope.db.insert(volunteer).values([{ userId: volunteerId }]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (createdClassIds.length > 0) {
      await scope.db.delete(course).where(inArray(course.id, createdClassIds));
      createdClassIds = [];
    }
    if (createdTermIds.length > 0) {
      await scope.db.delete(term).where(inArray(term.id, createdTermIds));
      createdTermIds = [];
    }
    if (createdUserIds.length > 0) {
      await scope.db.delete(user).where(inArray(user.id, createdUserIds));
      createdUserIds = [];
    }
    scope.dispose();
  });

  async function createTermAndClass(opts?: {
    publishTerm?: boolean;
    image?: string;
  }) {
    const termId = await termService.createTerm({
      name: `Test Term ${randomUUID()}`,
      startDate: "2026-06-01",
      endDate: "2026-08-31",
      holidays: [],
    });
    createdTermIds.push(termId);

    if (opts?.publishTerm) {
      await termService.publishTerm(termId);
    }

    const classId = await classService.createClass({
      termId,
      name: `Test Class ${randomUUID()}`,
      image: opts?.image,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("10:00:00"),
          localEndTime: Temporal.PlainTime.from("11:00:00"),
          volunteerUserIds: [volunteerId],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: {
            type: "single",
            extraDates: ["2026-07-15"],
          },
        },
      ],
    });
    createdClassIds.push(classId);

    return { termId, classId };
  }

  it("limits holiday exclusions and cancellations to one schedule", async () => {
    scope.mockSession.setAsAdmin({ id: instructorId });
    const termId = await termService.createTerm({
      name: randomUUID(),
      startDate: "2099-01-01",
      endDate: "2099-01-31",
      holidays: [{ startsOn: "2099-01-19", endsOn: "2099-01-19" }],
    });
    createdTermIds.push(termId);
    const first = { from: "2099-01-04", to: "2099-01-05" };
    const classId = await classService.createClass({
      termId,
      name: randomUUID(),
      category: "literacy",
      schedules: [10, 14].map((hour) => ({
        localStartTime: Temporal.PlainTime.from({ hour }),
        localEndTime: Temporal.PlainTime.from({ hour: hour + 1 }),
        volunteerUserIds: [],
        instructorUserIds: [instructorId],
        preferredVolunteerCount: 1,
        rule: { type: "weekly", weekday: "MO", interval: 1 },
        holidays: hour === 10 ? [first] : [],
      })),
    });
    createdClassIds.push(classId);
    await classService.publishClass(classId);
    const { schedules } = await classService.getClass(classId);
    const morning = schedules.find((s) => s.holidays?.length)!;
    expect(morning.holidays).toEqual([first]);
    const update = (holidays: (typeof first)[]) =>
      classService.updateClass({
        id: classId,
        addedSchedules: [],
        deletedSchedules: [],
        updatedSchedules: [
          {
            id: morning.id,
            holidays,
            addedVolunteerUserIds: [],
            removedVolunteerUserIds: [],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
        ],
      });
    await update([{ from: "2099-01-12", to: "2099-01-12" }]);
    await update([]);
    const rows = await scope.db
      .select({
        date: shift.date,
        canceled: shift.canceled,
        schedule: shift.scheduleId,
      })
      .from(shift)
      .where(eq(shift.courseId, classId))
      .orderBy(shift.date);
    expect(
      rows
        .filter((r) => r.schedule === morning.id)
        .map((r) => [r.date, r.canceled]),
    ).toEqual([
      ["2099-01-12", true],
      ["2099-01-26", false],
    ]);
    expect(
      rows
        .filter((r) => r.schedule !== morning.id)
        .map((r) => [r.date, r.canceled]),
    ).toEqual([
      ["2099-01-05", false],
      ["2099-01-12", false],
      ["2099-01-26", false],
    ]);
    expect(
      (await classService.getClass(classId)).schedules.find(
        (s) => s.id === morning.id,
      )?.holidays,
    ).toEqual([]);
  });

  async function createUnscheduledClass(termId: string) {
    const classId = await classService.createClass({
      termId,
      name: "Unscheduled class",
      category: "Literacy",
      schedules: [],
    });
    createdClassIds.push(classId);

    return classId;
  }

  it("publishes explicit boundary dates once and applies both holiday calendars", async () => {
    const termId = await termService.createTerm({
      name: randomUUID(),
      startDate: "2027-01-04",
      endDate: "2027-04-30",
      holidays: [{ startsOn: "2027-02-01", endsOn: "2027-02-02" }],
    });
    createdTermIds.push(termId);
    const common = {
      localStartTime: Temporal.PlainTime.from("19:00"),
      localEndTime: Temporal.PlainTime.from("20:30"),
      volunteerUserIds: [],
      instructorUserIds: [instructorId],
      preferredVolunteerCount: 1,
    };
    const classId = await classService.createClass({
      termId,
      name: randomUUID(),
      category: "literacy",
      schedules: [
        { ...common, rule: { type: "single", extraDates: ["2027-01-04"] } },
        {
          ...common,
          effectiveStart: "2027-01-05",
          effectiveEnd: "2027-04-29",
          holidays: [{ from: "2027-02-03", to: "2027-02-04" }],
          rule: {
            type: "single",
            extraDates: [
              "2027-01-04",
              "2027-01-05",
              "2027-01-05",
              "2027-02-02",
              "2027-02-03",
              "2027-04-29",
              "2027-04-30",
            ],
          },
        },
        { ...common, rule: { type: "single", extraDates: ["2027-04-30"] } },
      ],
    });
    createdClassIds.push(classId);
    await classService.publishClass(classId);
    await classService.publishClass(classId);
    const rows = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId))
      .orderBy(shift.date);
    expect(rows.map((row) => row.date)).toEqual([
      "2027-01-04",
      "2027-01-05",
      "2027-04-29",
      "2027-04-30",
    ]);
    for (const row of rows) {
      expect(
        row.startAt
          .toZonedDateTimeISO(NEURON_TIMEZONE)
          .toPlainDateTime()
          .toString(),
      ).toBe(`${row.date}T19:00:00`);
      expect(row.endAt.since(row.startAt).total("minutes")).toBe(90);
    }
  });

  it("reports a partial batch failure and retries only the failed draft", async () => {
    const good = await createTermAndClass();
    const bad = await createTermAndClass();
    const [broken] = await scope.db
      .select()
      .from(schedule)
      .where(eq(schedule.courseId, bad.classId));
    await scope.db
      .update(schedule)
      .set({ rrule: "invalid" })
      .where(eq(schedule.id, broken!.id));
    const error = await classService
      .publishAllClasses()
      .catch((err: unknown) => err);
    expect(error).toMatchObject({
      message: "Failed to publish 1 of 2 classes.",
      cause: expect.any(AggregateError),
    });
    const aggregate = (error as { cause: AggregateError }).cause;
    expect(aggregate.errors).toHaveLength(1);
    expect((aggregate.errors[0] as Error).message).toContain(bad.classId);
    const readShifts = () =>
      scope.db
        .select({ id: shift.id, classId: shift.courseId })
        .from(shift)
        .where(inArray(shift.courseId, [good.classId, bad.classId]));
    const first = await readShifts();
    expect(first).toEqual([{ id: expect.any(String), classId: good.classId }]);
    await scope.db
      .update(schedule)
      .set({ rrule: broken!.rrule })
      .where(eq(schedule.id, broken!.id));
    await classService.publishAllClasses();
    const retried = await readShifts();
    expect(retried).toHaveLength(2);
    expect(retried).toEqual(
      expect.arrayContaining([
        ...first,
        { id: expect.any(String), classId: bad.classId },
      ]),
    );
  });

  it("skips a draft deleted after batch selection but still rejects direct publication", async () => {
    const { classId } = await createTermAndClass();
    await raceWithWrite(
      async (tx) => {
        await tx.delete(course).where(eq(course.id, classId));
      },
      () => classService.publishAllClasses(),
    );
    await expect(classService.publishClass(classId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  // Run the first service in a savepoint so raceWithWrite can hold its
  // changes open until the second connection is waiting on the row lock.
  function servicesIn(tx: Transaction) {
    const child = scope.container.createScope();
    child.register({ db: asValue(tx) });
    return child.cradle;
  }

  it("publishes against a concurrent term edit that commits first", async () => {
    const { termId, classId } = await createTermAndClass();
    const input = UpdateTermInput.parse({
      id: termId,
      name: "Edited",
      addedHolidays: [{ startsOn: "2026-07-15", endsOn: "2026-07-15" }],
    });
    await raceWithWrite(
      async (tx) => {
        await servicesIn(tx).termService.updateTerm(input);
      },
      () => classService.publishClass(classId),
    );
    expect(
      await scope.db.query.shift.findMany({
        where: eq(shift.courseId, classId),
      }),
    ).toEqual([]);
    // Even a publication with zero occurrences freezes the calendar.
    await expect(
      termService.updateTerm({
        ...input,
        addedHolidays: [],
        endDate: "2026-08-01",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects a term edit waiting on a concurrent publication", async () => {
    const { termId, classId } = await createTermAndClass();
    const original = await termService.getTerm(termId);
    await expect(
      raceWithWrite(
        (tx) => servicesIn(tx).classService.publishClass(classId),
        async () => {
          await termService.updateTerm(
            UpdateTermInput.parse({
              id: termId,
              name: "Rejected",
              startDate: "2026-08-01",
            }),
          );
        },
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await termService.getTerm(termId)).toEqual(original);
    expect(
      await scope.db.query.shift.findMany({
        where: eq(shift.courseId, classId),
      }),
    ).toMatchObject([{ date: "2026-07-15", canceled: false }]);
  });

  it("sees a shift committed while waiting on a draft course lock", async () => {
    const { termId, classId } = await createTermAndClass();
    const slot = (await classService.getClass(classId)).schedules[0]!;
    await expect(
      raceWithWrite(
        (tx) =>
          servicesIn(tx).shiftService.createShift(
            {
              scheduleId: slot.id,
              date: Temporal.PlainDate.from("2026-07-15"),
              startAt: Temporal.Instant.from("2026-07-15T17:00:00Z"),
              endAt: Temporal.Instant.from("2026-07-15T18:00:00Z"),
            },
            tx,
          ),
        () =>
          termService.updateTerm(
            UpdateTermInput.parse({
              id: termId,
              name: "Rejected",
              endDate: "2026-06-30",
            }),
          ),
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await termService.getTerm(termId)).endDate).toBe("2026-08-31");
  });

  it("returns the winning shift ID when a concurrent insert commits", async () => {
    const { classId } = await createTermAndClass();
    const [slot] = await scope.db
      .select()
      .from(schedule)
      .where(eq(schedule.courseId, classId));
    const shiftService = scope.container.resolve("shiftService");
    const input = {
      scheduleId: slot!.id,
      date: Temporal.PlainDate.from("2026-07-15"),
      startAt: Temporal.Instant.from("2026-07-15T17:00:00Z"),
      endAt: Temporal.Instant.from("2026-07-15T18:00:00Z"),
    };
    const [winner, second] = await raceWithWrite(
      (tx) => shiftService.createShift(input, tx),
      () => shiftService.createShift(input),
    );
    expect(second).toBe(winner);
    expect(
      await scope.db
        .select({ id: shift.id })
        .from(shift)
        .where(eq(shift.courseId, classId)),
    ).toEqual([{ id: winner }]);
  });

  it("reuses a canceled occurrence on conflict and rejects direct duplicate inserts", async () => {
    const { classId } = await createTermAndClass();
    const [slot] = await scope.db
      .select()
      .from(schedule)
      .where(eq(schedule.courseId, classId));
    const existing = {
      courseId: classId,
      scheduleId: slot!.id,
      date: "2026-07-15",
      startAt: Temporal.Instant.from("2026-07-15T18:00:00Z"),
      endAt: Temporal.Instant.from("2026-07-15T19:00:00Z"),
      canceled: true,
    };
    const [saved] = await scope.db.insert(shift).values(existing).returning();
    await expect(scope.db.insert(shift).values(existing)).rejects.toMatchObject(
      { cause: { code: "23505", constraint_name: "uq_shift_schedule_date" } },
    );
    await classService.publishClass(classId);
    const id = await scope.container.resolve("shiftService").createShift({
      ...existing,
      date: Temporal.PlainDate.from(existing.date),
    });
    expect(id).toBe(saved!.id);
    expect(
      await scope.db.select().from(shift).where(eq(shift.courseId, classId)),
    ).toEqual([saved]);
  });

  it("takes the final shift lock before locking dependent tables", async () => {
    // The reconciliation fixture already holds this lock from dropping the
    // unique index. Check the initial migration statement in a clean transaction.
    await scope.db.transaction(async (tx) => {
      await tx.execute(sql.raw(occurrenceMigration[0]!));
      const locks = await tx.execute(sql`
        SELECT relation::regclass::text AS name, mode FROM pg_locks
        WHERE pid = pg_backend_pid() AND granted
          AND relation IN ('shift'::regclass, 'shift_attendance'::regclass,
                           'coverage_request'::regclass, 'notification'::regclass)
      `);
      expect([...locks]).toEqual([
        { name: "shift", mode: "AccessExclusiveLock" },
      ]);
    });
  });

  it("reconciles attendance, active coverage and notification references before indexing", async () => {
    const { classId } = await createTermAndClass();
    await classService.publishClass(classId);
    const [original] = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId));
    // With equal activity the live shift must win even against a lower ID.
    const duplicateId = "00000000-0000-4000-8000-000000000001";
    const competingId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const historyId = randomUUID();
    const otherUserId = randomUUID();
    const thirdUserId = randomUUID();
    createdUserIds.push(otherUserId, thirdUserId);

    // Simulate the previous schema transactionally so a failed migration or
    // assertion rolls back the fixture and restores the unique index.
    await scope.db.transaction(async (tx) => {
      await tx.execute(sql`DROP INDEX uq_shift_schedule_date`);
      await tx.execute(sql`CREATE INDEX idx_shift_slot ON shift (schedule_id)`);
      await tx.insert(shift).values([
        { ...original!, id: duplicateId, canceled: true },
        { ...original!, id: competingId, canceled: true },
        { ...original!, id: historyId },
      ]);
      await tx.insert(user).values([
        {
          id: otherUserId,
          name: "Other",
          lastName: "Volunteer",
          email: `${otherUserId}@test.com`,
          role: "volunteer",
        },
        {
          id: thirdUserId,
          name: "Third",
          lastName: "Volunteer",
          email: `${thirdUserId}@test.com`,
          role: "volunteer",
        },
      ]);
      await tx
        .insert(volunteer)
        .values([{ userId: otherUserId }, { userId: thirdUserId }]);
      const checkedInAt = Temporal.Instant.from("2026-07-15T17:00:00Z");
      await tx.insert(shiftAttendance).values([
        { shiftId: original!.id, userId: volunteerId, status: "absent" },
        { shiftId: historyId, userId: otherUserId, status: "present" },
        {
          shiftId: duplicateId,
          userId: volunteerId,
          status: "present",
          checkedInAt,
          minutesWorked: 60,
        },
      ]);
      await tx.insert(coverageRequest).values([
        {
          shiftId: original!.id,
          category: "other",
          details: "Open",
          status: "open",
          requestingVolunteerUserId: volunteerId,
        },
        {
          shiftId: duplicateId,
          category: "other",
          details: "Resolved earlier",
          status: "resolved",
          requestedAt: Temporal.Instant.from("2026-07-14T10:00:00Z"),
          requestingVolunteerUserId: volunteerId,
          coveredByVolunteerUserId: otherUserId,
        },
        {
          shiftId: competingId,
          category: "other",
          details: "Resolved later",
          status: "resolved",
          requestedAt: Temporal.Instant.from("2026-07-14T11:00:00Z"),
          requestingVolunteerUserId: volunteerId,
          coveredByVolunteerUserId: thirdUserId,
        },
        {
          shiftId: historyId,
          category: "other",
          details: "Previously withdrawn",
          status: "withdrawn",
          requestingVolunteerUserId: volunteerId,
          version: 3,
        },
      ]);
      const notifId = randomUUID();
      await tx.insert(notification).values({
        id: notifId,
        userId: volunteerId,
        type: "shift.reminder",
        title: "Reminder",
        body: "Shift soon",
        sourceType: "shift",
        sourceId: duplicateId,
        linkUrl: `/schedule?shiftId=${duplicateId}`,
      });
      for (const statement of occurrenceMigration) {
        await tx.execute(sql.raw(statement));
      }
      expect(
        await tx.select().from(shift).where(eq(shift.courseId, classId)),
      ).toEqual([original]);
      const attendance = await tx
        .select()
        .from(shiftAttendance)
        .where(eq(shiftAttendance.shiftId, original!.id));
      expect(attendance).toHaveLength(2);
      expect(attendance.find((a) => a.userId === otherUserId)?.status).toBe(
        "present",
      );
      expect(attendance.find((a) => a.userId === volunteerId)).toMatchObject({
        status: "present",
        checkedInAt,
        minutesWorked: 60,
      });
      const coverage = await tx
        .select({
          details: coverageRequest.details,
          status: coverageRequest.status,
          version: coverageRequest.version,
          coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
        })
        .from(coverageRequest)
        .where(eq(coverageRequest.shiftId, original!.id))
        .orderBy(coverageRequest.version, coverageRequest.details);
      expect(coverage).toEqual([
        {
          details: "Resolved earlier",
          status: "resolved",
          version: 1,
          coveredByVolunteerUserId: otherUserId,
        },
        {
          details: "Open",
          status: "withdrawn",
          version: 2,
          coveredByVolunteerUserId: null,
        },
        {
          details: "Resolved later",
          status: "withdrawn",
          version: 2,
          coveredByVolunteerUserId: null,
        },
        {
          details: "Previously withdrawn",
          status: "withdrawn",
          version: 3,
          coveredByVolunteerUserId: null,
        },
      ]);
      const [notice] = await tx
        .select()
        .from(notification)
        .where(eq(notification.id, notifId));
      expect(notice?.sourceId).toBe(original!.id);
      expect(notice?.linkUrl).toBe(`/schedule?shiftId=${original!.id}`);
    });
  });

  it("combines coverage and attendance onto a live shift even when a canceled duplicate has more activity", async () => {
    const { classId } = await createTermAndClass();
    await classService.publishClass(classId);
    const [original] = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId));
    const duplicateId = "00000000-0000-4000-8000-000000000002";
    const otherUserId = randomUUID();
    createdUserIds.push(otherUserId);

    await scope.db.transaction(async (tx) => {
      await tx.execute(sql`DROP INDEX uq_shift_schedule_date`);
      await tx.execute(sql`CREATE INDEX idx_shift_slot ON shift (schedule_id)`);
      await tx
        .insert(shift)
        .values({ ...original!, id: duplicateId, canceled: true });
      await tx.insert(user).values({
        id: otherUserId,
        name: "Other",
        lastName: "Volunteer",
        email: `${otherUserId}@test.com`,
        role: "volunteer",
      });
      await tx.insert(volunteer).values({ userId: otherUserId });
      await tx.insert(shiftAttendance).values({
        shiftId: duplicateId,
        userId: volunteerId,
        status: "present",
        checkedInAt: Temporal.Instant.from("2026-07-15T17:00:00Z"),
        minutesWorked: 60,
      });
      await tx.insert(coverageRequest).values([
        {
          shiftId: duplicateId,
          category: "other",
          details: "Open 1",
          status: "open",
          requestingVolunteerUserId: volunteerId,
        },
        {
          shiftId: duplicateId,
          category: "other",
          details: "Open 2",
          status: "open",
          requestingVolunteerUserId: otherUserId,
        },
      ]);
      for (const statement of occurrenceMigration) {
        await tx.execute(sql.raw(statement));
      }
      expect(
        await tx.select().from(shift).where(eq(shift.courseId, classId)),
      ).toEqual([original]);
      const combinedAttendance = await tx
        .select({
          userId: shiftAttendance.userId,
          status: shiftAttendance.status,
        })
        .from(shiftAttendance)
        .where(eq(shiftAttendance.shiftId, original!.id));
      expect(combinedAttendance).toEqual([
        { userId: volunteerId, status: "present" },
      ]);
      const combinedCoverage = await tx
        .select({ shiftId: coverageRequest.shiftId })
        .from(coverageRequest)
        .where(eq(coverageRequest.shiftId, original!.id));
      expect(combinedCoverage).toHaveLength(2);
    });
  });

  it("publishes only scheduled drafts in a mixed batch", async () => {
    const { termId, classId } = await createTermAndClass();
    const draftId = await createUnscheduledClass(termId);
    await classService.publishAllClasses();
    const shifts = await scope.db
      .select({ classId: schedule.courseId })
      .from(shift)
      .innerJoin(schedule, eq(schedule.id, shift.scheduleId))
      .where(inArray(schedule.courseId, [classId, draftId]));
    expect(shifts).toEqual([{ classId }]);
    const rows = await scope.db
      .select({ id: course.id, published: course.published })
      .from(course)
      .where(eq(course.termId, termId));
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: classId, published: true },
        { id: draftId, published: false },
      ]),
    );
  });

  it("rejects publishing a class without schedules and keeps it a draft", async () => {
    const { termId } = await createTermAndClass();
    const classId = await createUnscheduledClass(termId);
    await expect(classService.publishClass(classId)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Add at least one schedule before publishing this class.",
    });
    const [saved] = await scope.db
      .select({ published: course.published })
      .from(course)
      .where(eq(course.id, classId));
    expect(saved?.published).toBe(false);
  });

  describe("class creation", () => {
    it("should allow creating a non-exercise class without levels", async () => {
      const termId = await termService.createTerm({
        name: `Test Term ${randomUUID()}`,
        startDate: "2026-06-01",
        endDate: "2026-08-31",
        holidays: [],
      });
      createdTermIds.push(termId);

      const classId = await classService.createClass({
        termId,
        name: `Non-Exercise Class ${randomUUID()}`,
        lowerLevel: null,
        upperLevel: null,
        category: "Literacy",
        schedules: [],
      });
      createdClassIds.push(classId);

      const result = await classService.getClass(classId);
      expect(result.id).toBe(classId);
      expect(result.lowerLevel).toBeNull();
      expect(result.upperLevel).toBeNull();
    });

    it.each([
      ["09:00", "End time must be after start time."],
      ["09:30:30", "Start and end times must be whole minutes."],
    ])("rejects a schedule ending at %s", async (localEndTime, message) => {
      const termId = await termService.createTerm({
        name: `Test Term ${randomUUID()}`,
        startDate: "2026-06-01",
        endDate: "2026-08-31",
        holidays: [],
      });
      createdTermIds.push(termId);

      await expect(
        classService.createClass({
          termId,
          name: `Zero-Length Class ${randomUUID()}`,
          lowerLevel: null,
          upperLevel: null,
          category: "Literacy",
          schedules: [
            {
              localStartTime: Temporal.PlainTime.from("09:00"),
              localEndTime: Temporal.PlainTime.from(localEndTime),
              volunteerUserIds: [],
              preferredVolunteerCount: 1,
              instructorUserIds: [],
              rule: { type: "single", extraDates: ["2026-06-10"] },
            },
          ],
        }),
      ).rejects.toThrow(message);
    });

    it.each([
      ["an end before its start", "2026-07-15", "2026-07-01"],
      ["a start after the term ends", "2026-09-15", undefined],
    ])(
      "rejects a schedule with %s",
      async (_case, effectiveStart, effectiveEnd) => {
        const termId = await termService.createTerm({
          name: `Test Term ${randomUUID()}`,
          startDate: "2026-06-01",
          endDate: "2026-08-31",
          holidays: [],
        });
        createdTermIds.push(termId);

        await expect(
          classService.createClass({
            termId,
            name: `Inverted Range Class ${randomUUID()}`,
            lowerLevel: null,
            upperLevel: null,
            category: "Literacy",
            schedules: [
              {
                localStartTime: Temporal.PlainTime.from("09:00"),
                localEndTime: Temporal.PlainTime.from("10:00"),
                volunteerUserIds: [],
                preferredVolunteerCount: 1,
                instructorUserIds: [],
                effectiveStart,
                effectiveEnd,
                rule: { type: "weekly", weekday: "MO", interval: 1 },
              },
            ],
          }),
        ).rejects.toThrow(
          "A schedule's end date can't be before its start date.",
        );
      },
    );

    it("does not queue assignment changes for an unpublished class", async () => {
      const { classId } = await createTermAndClass();
      const classData = await classService.getClass(classId);
      const scheduleId = classData.schedules[0]!.id;

      await classService.updateClass({
        id: classId,
        addedSchedules: [],
        deletedSchedules: [],
        updatedSchedules: [
          {
            id: scheduleId,
            addedVolunteerUserIds: [],
            removedVolunteerUserIds: [volunteerId],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
        ],
      });

      expect(
        mockJobService.calls.filter(
          (call) => call.jobName === NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
        ),
      ).toHaveLength(0);
    });

    it("records only newly inserted schedule assignments", async () => {
      const { classId } = await createTermAndClass({ publishTerm: true });
      const classData = await classService.getClass(classId);
      const scheduleId = classData.schedules[0]!.id;
      const addedVolunteerId = randomUUID();
      createdUserIds.push(addedVolunteerId);

      await scope.db.insert(user).values({
        id: addedVolunteerId,
        name: "Vol",
        lastName: "Two",
        email: `vol-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      });
      await scope.db.insert(volunteer).values({ userId: addedVolunteerId });
      await classService.publishClass(classId);

      // xmin changes on any row update, even a byte-identical RRULE rewrite.
      const readSchedule = () =>
        scope.db
          .select({
            version: sql<string>`xmin::text`,
            rrule: schedule.rrule,
            duration: schedule.durationMinutes,
          })
          .from(schedule)
          .where(eq(schedule.id, scheduleId));
      const before = await readSchedule();

      const update = {
        id: classId,
        addedSchedules: [],
        deletedSchedules: [],
        updatedSchedules: [
          {
            id: scheduleId,
            addedVolunteerUserIds: [addedVolunteerId],
            removedVolunteerUserIds: [],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
        ],
      };

      await classService.updateClass(update);

      const queued = () =>
        mockJobService.calls.filter(
          (call) => call.jobName === NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
        );
      expect(queued()).toHaveLength(1);
      expect(queued()[0]?.data).toMatchObject({
        scheduleId,
        volunteerUserId: addedVolunteerId,
        change: "added",
      });

      await classService.updateClass(update);
      expect(queued()).toHaveLength(1);

      await classService.updateClass({
        id: classId,
        addedSchedules: [],
        deletedSchedules: [],
        updatedSchedules: [
          {
            id: scheduleId,
            addedVolunteerUserIds: [],
            removedVolunteerUserIds: [addedVolunteerId],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
        ],
      });
      expect(queued()).toHaveLength(2);
      expect(queued()[1]?.data).toMatchObject({
        scheduleId,
        volunteerUserId: addedVolunteerId,
        change: "removed",
      });

      await classService.updateClass(update);
      expect(queued()).toHaveLength(3);
      expect(await readSchedule()).toEqual(before);
      expect(queued()[2]?.data).toMatchObject({
        scheduleId,
        volunteerUserId: addedVolunteerId,
        change: "added",
      });
    });
  });

  describe("term published visibility", () => {
    it("admin should see classes in unpublished terms via getClass", async () => {
      const { classId } = await createTermAndClass({ publishTerm: false });

      const result = await classService.getClass(classId);
      expect(result.id).toBe(classId);
    });

    it("volunteer should not see classes in unpublished terms via getClass", async () => {
      const { classId } = await createTermAndClass({ publishTerm: false });

      scope.mockSession.setAsVolunteer();

      await expect(classService.getClass(classId)).rejects.toThrow();
    });

    it("volunteer should see classes in published terms via getClass", async () => {
      const { classId } = await createTermAndClass({ publishTerm: true });

      scope.mockSession.setAsVolunteer();

      const result = await classService.getClass(classId);
      expect(result.id).toBe(classId);
    });

    it("admin should see classes in unpublished terms via getClassesForRequest", async () => {
      const { termId } = await createTermAndClass({ publishTerm: false });

      const result = await classService.getClassesForRequest({ term: termId });
      expect(result.classes.length).toBeGreaterThanOrEqual(1);
    });

    it("volunteer should not see unpublished terms via getClassesForRequest", async () => {
      const { termId } = await createTermAndClass({ publishTerm: false });

      scope.mockSession.setAsVolunteer();

      await expect(
        classService.getClassesForRequest({ term: termId }),
      ).rejects.toThrow();
    });

    it("volunteer should see published terms via getClassesForRequest", async () => {
      const { termId } = await createTermAndClass({ publishTerm: true });

      scope.mockSession.setAsVolunteer();

      const result = await classService.getClassesForRequest({
        term: termId,
      });
      expect(result.classes.length).toBeGreaterThanOrEqual(1);
    });

    it("volunteer should not see classes from unpublished terms in getClassesForSelect", async () => {
      const { classId } = await createTermAndClass({ publishTerm: false });

      scope.mockSession.setAsVolunteer();

      const result = await classService.getClassesForSelect();
      expect(result.some((c) => c.id === classId)).toBe(false);
    });

    it("volunteer should see classes from published terms in getClassesForSelect", async () => {
      const { classId } = await createTermAndClass({ publishTerm: true });

      scope.mockSession.setAsVolunteer();

      const result = await classService.getClassesForSelect();
      expect(result.some((c) => c.id === classId)).toBe(true);
    });

    it("volunteer should not see classes from unpublished terms via getClasses", async () => {
      const { classId } = await createTermAndClass({ publishTerm: false });

      scope.mockSession.setAsVolunteer();

      await expect(classService.getClasses([classId])).rejects.toThrow();
    });
  });

  describe("schedule updates and empty array guards", () => {
    it("rejects foreign, missing, repeated and overlapping IDs before editing schedules", async () => {
      const { classId } = await createTermAndClass();
      const other = await createTermAndClass();
      const original = await classService.getClass(classId);
      const foreign = await classService.getClass(other.classId);
      const id = original.schedules[0]!.id;
      const otherId = foreign.schedules[0]!.id;
      const update = { id, preferredVolunteerCount: 4 };
      for (const edits of [
        { updatedSchedules: [update, { ...update, id: otherId }] },
        { deletedSchedules: [id, otherId] },
        { deletedSchedules: [randomUUID()] },
        { updatedSchedules: [update, update] },
        { deletedSchedules: [id, id] },
        { updatedSchedules: [update], deletedSchedules: [id] },
      ]) {
        await expect(
          classService.updateClass(
            UpdateClass.parse({
              id: classId,
              name: "Rejected",
              ...edits,
            }),
          ),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      expect(await classService.getClass(classId)).toEqual(original);
      expect(await classService.getClass(other.classId)).toEqual(foreign);
    });

    it("rejects a start-only change after publication but allows staffing edits", async () => {
      const { classId } = await createTermAndClass();
      const id = (await classService.getClass(classId)).schedules[0]!.id;
      const editStart = (localStartTime: string) =>
        classService.updateClass(
          UpdateClass.parse({
            id: classId,
            updatedSchedules: [{ id, localStartTime }],
          }),
        );
      await expect(editStart("11:00")).rejects.toThrow(
        "End time must be after start time",
      );
      await classService.publishClass(classId);
      const shifts = () =>
        scope.db.query.shift.findMany({ where: eq(shift.courseId, classId) });
      const before = await shifts();
      await expect(editStart("09:00")).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      await classService.updateClass(
        UpdateClass.parse({
          id: classId,
          name: "Renamed",
          updatedSchedules: [{ id, preferredVolunteerCount: 3 }],
        }),
      );
      expect(await classService.getClass(classId)).toMatchObject({
        name: "Renamed",
        schedules: [
          {
            preferredVolunteerCount: 3,
            durationMinutes: 60,
            rule: { localStartTime: "10:00:00" },
          },
        ],
      });
      expect(await shifts()).toEqual(before);
    });

    it("preserves each schedule's own rule when updating multiple schedules in reverse order", async () => {
      const termId = await termService.createTerm({
        name: `Multi Schedule Term ${randomUUID()}`,
        startDate: "2026-06-01",
        endDate: "2026-08-31",
        holidays: [],
      });
      createdTermIds.push(termId);

      const classId = await classService.createClass({
        termId,
        name: `Multi Schedule Class ${randomUUID()}`,
        lowerLevel: 1,
        upperLevel: 2,
        category: "literacy",
        schedules: [
          {
            localStartTime: Temporal.PlainTime.from("09:00:00"),
            localEndTime: Temporal.PlainTime.from("10:00:00"),
            volunteerUserIds: [],
            preferredVolunteerCount: 1,
            instructorUserIds: [],
            rule: { type: "weekly", weekday: "MO", interval: 1 },
          },
          {
            localStartTime: Temporal.PlainTime.from("14:00:00"),
            localEndTime: Temporal.PlainTime.from("16:00:00"),
            volunteerUserIds: [],
            preferredVolunteerCount: 2,
            instructorUserIds: [],
            rule: { type: "weekly", weekday: "FR", interval: 1 },
          },
        ],
      });
      createdClassIds.push(classId);

      const created = await classService.getClass(classId);
      const monSchedule = created.schedules.find(
        (s) => s.rule.type === "weekly" && s.rule.weekday === "MO",
      )!;
      const friSchedule = created.schedules.find(
        (s) => s.rule.type === "weekly" && s.rule.weekday === "FR",
      )!;

      // Update in reversed order so array index != DB return order
      await classService.updateClass({
        id: classId,
        addedSchedules: [],
        deletedSchedules: [],
        updatedSchedules: [
          {
            id: friSchedule.id,
            localStartTime: Temporal.PlainTime.from("14:30"),
            preferredVolunteerCount: 3,
            addedVolunteerUserIds: [],
            removedVolunteerUserIds: [],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
          {
            id: monSchedule.id,
            localEndTime: Temporal.PlainTime.from("10:15"),
            preferredVolunteerCount: 4,
            addedVolunteerUserIds: [],
            removedVolunteerUserIds: [],
            addedInstructorUserIds: [],
            removedInstructorUserIds: [],
          },
        ],
      });

      const updated = await classService.getClass(classId);
      const updatedMon = updated.schedules.find(
        (s) => s.id === monSchedule.id,
      )!;
      const updatedFri = updated.schedules.find(
        (s) => s.id === friSchedule.id,
      )!;

      expect(updatedMon.rule).toMatchObject({ type: "weekly", weekday: "MO" });
      expect(updatedMon.durationMinutes).toBe(75);
      expect(updatedMon.preferredVolunteerCount).toBe(4);

      expect(updatedFri.rule).toMatchObject({ type: "weekly", weekday: "FR" });
      expect(updatedFri.rule.localStartTime).toBe("14:30:00");
      expect(updatedFri.durationMinutes).toBe(90);
      expect(updatedFri.preferredVolunteerCount).toBe(3);
    });

    it("returns an empty array for getClasses([])", async () => {
      await expect(classService.getClasses([])).resolves.toEqual([]);
    });
  });

  describe("transactional image cleanup", () => {
    it("preserves the previous image when later published-class recurrence validation fails", async () => {
      const oldImageKey = `old-${randomUUID()}.webp`;
      const newImageKey = `new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      const { classId } = await createTermAndClass({ image: oldImageKey });
      await classService.publishClass(classId);

      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");

      await expect(
        classService.updateClass({
          id: classId,
          image: newImageKey,
          addedSchedules: [
            {
              localStartTime: Temporal.PlainTime.from("12:00:00"),
              localEndTime: Temporal.PlainTime.from("13:00:00"),
              volunteerUserIds: [volunteerId],
              preferredVolunteerCount: 1,
              instructorUserIds: [instructorId],
              rule: {
                type: "single",
                extraDates: ["2026-07-20"],
              },
            },
          ],
          updatedSchedules: [],
          deletedSchedules: [],
        }),
      ).rejects.toThrow("Schedule recurrence cannot be changed");

      const updatedClass = await classService.getClass(classId);
      expect(updatedClass.image).toBe(oldImageKey);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);
      expect(mockJobService.calls).toHaveLength(0);
    });

    it("preserves the previous image when later schedule role validation fails and rolls back", async () => {
      const oldImageKey = `old-${randomUUID()}.webp`;
      const newImageKey = `new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      const { classId } = await createTermAndClass({ image: oldImageKey });
      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");

      await expect(
        classService.updateClass({
          id: classId,
          image: newImageKey,
          addedSchedules: [
            {
              localStartTime: Temporal.PlainTime.from("12:00:00"),
              localEndTime: Temporal.PlainTime.from("13:00:00"),
              volunteerUserIds: [instructorId],
              preferredVolunteerCount: 1,
              instructorUserIds: [instructorId],
              rule: {
                type: "single",
                extraDates: ["2026-07-20"],
              },
            },
          ],
          updatedSchedules: [],
          deletedSchedules: [],
        }),
      ).rejects.toThrow("All assigned volunteers must have the volunteer role");

      const updatedClass = await classService.getClass(classId);
      expect(updatedClass.image).toBe(oldImageKey);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);
      expect(mockJobService.calls).toHaveLength(0);
    });

    it("never schedules deletion for same-key, omitted, undefined, or initial-attach updates", async () => {
      const imageKey = `keep-${randomUUID()}.webp`;
      mockImageService.simulateUpload(imageKey);

      const { classId } = await createTermAndClass();
      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");
      const startSpy = vi.spyOn(mockJobService, "start");

      // Non-image update should not bootstrap jobService
      await classService.updateClass({
        id: classId,
        name: "Name Only Update",
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });
      expect(startSpy).not.toHaveBeenCalled();

      // Attaching initial image (null -> key) should not schedule deletion
      await classService.updateClass({
        id: classId,
        image: imageKey,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });

      // Same-key and explicit undefined updates should not schedule deletion
      await classService.updateClass({
        id: classId,
        name: "Renamed Class",
        image: imageKey,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });
      await classService.updateClass({
        id: classId,
        image: undefined,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });

      const updatedClass = await classService.getClass(classId);
      expect(updatedClass.name).toBe("Renamed Class");
      expect(updatedClass.image).toBe(imageKey);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockImageService.storedImages.has(imageKey)).toBe(true);
      expect(mockJobService.calls).toHaveLength(0);
    });

    it("enqueues transactional cleanup on replacement and null-clear, and deletes when job runs", async () => {
      const oldImageKey = `old-${randomUUID()}.webp`;
      const newImageKey = `new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      const { classId } = await createTermAndClass({ image: oldImageKey });
      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");

      await classService.updateClass({
        id: classId,
        image: newImageKey,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });

      expect((await classService.getClass(classId)).image).toBe(newImageKey);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockJobService.calls).toEqual([
        {
          jobName: DELETE_IMAGE_JOB_NAME,
          data: { imageKey: oldImageKey },
          options: { transaction: expect.anything() },
        },
      ]);

      await deleteImageJob.handler(
        { imageKey: oldImageKey },
        { container: scope.container, cradle: scope.container.cradle },
      );
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(false);
      expect(mockImageService.storedImages.has(newImageKey)).toBe(true);

      // Clearing to null schedules deletion of newImageKey
      await classService.updateClass({
        id: classId,
        image: null,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });
      const [dbRow] = await scope.db
        .select({ image: course.image })
        .from(course)
        .where(eq(course.id, classId));
      expect(dbRow?.image).toBeNull();
      expect(mockJobService.calls[1]).toEqual({
        jobName: DELETE_IMAGE_JOB_NAME,
        data: { imageKey: newImageKey },
        options: { transaction: expect.anything() },
      });

      await deleteImageJob.handler(
        { imageKey: newImageKey },
        { container: scope.container, cradle: scope.container.cradle },
      );
      expect(mockImageService.storedImages.has(newImageKey)).toBe(false);
    });

    it("preserves exact object keys with leading or trailing whitespace during lookup and deletion", async () => {
      const spacedImageKey = `spaced-${randomUUID()}.webp `;
      mockImageService.simulateUpload(spacedImageKey);

      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");
      await deleteImageJob.handler(
        { imageKey: spacedImageKey },
        { container: scope.container, cradle: scope.container.cradle },
      );

      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).toHaveBeenCalledWith(spacedImageKey);
      expect(mockImageService.storedImages.has(spacedImageKey)).toBe(false);
    });

    it("skips deletion in cleanup job when image key is still referenced by a class or user", async () => {
      const courseImageKey = `shared-course-${randomUUID()}.webp`;
      const userImageKey = `shared-user-${randomUUID()}.webp`;
      mockImageService.simulateUpload(courseImageKey);
      mockImageService.simulateUpload(userImageKey);

      await createTermAndClass({ image: courseImageKey });
      await scope.db
        .update(user)
        .set({ image: userImageKey })
        .where(eq(user.id, volunteerId));

      const deleteSpy = vi.spyOn(mockImageService, "deleteImage");

      await deleteImageJob.handler(
        { imageKey: courseImageKey },
        { container: scope.container, cradle: scope.container.cradle },
      );
      await deleteImageJob.handler(
        { imageKey: userImageKey },
        { container: scope.container, cradle: scope.container.cradle },
      );

      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockImageService.storedImages.has(courseImageKey)).toBe(true);
      expect(mockImageService.storedImages.has(userImageKey)).toBe(true);
    });

    it("enqueues cleanup on deleteClass only when an image exists and rolls back on enqueue failure", async () => {
      const imageKey = `deleted-class-${randomUUID()}.webp`;
      mockImageService.simulateUpload(imageKey);

      const { classId: classWithImage } = await createTermAndClass({
        image: imageKey,
      });
      const { classId: classWithoutImage } = await createTermAndClass();

      await classService.deleteClass(classWithoutImage);
      createdClassIds = createdClassIds.filter(
        (id) => id !== classWithoutImage,
      );
      expect(mockJobService.calls).toHaveLength(0);

      // Failed enqueue rolls back the deletion
      vi.spyOn(mockJobService, "run").mockRejectedValueOnce(
        new Error("pg-boss enqueue failed"),
      );
      await expect(classService.deleteClass(classWithImage)).rejects.toThrow(
        "pg-boss enqueue failed",
      );
      expect((await classService.getClass(classWithImage)).image).toBe(
        imageKey,
      );

      await classService.deleteClass(classWithImage);
      createdClassIds = createdClassIds.filter((id) => id !== classWithImage);
      expect(mockJobService.calls).toEqual([
        {
          jobName: DELETE_IMAGE_JOB_NAME,
          data: { imageKey },
          options: { transaction: expect.anything() },
        },
      ]);
    });

    it("rolls back updateClass if transactional cleanup enqueue fails", async () => {
      const oldImageKey = `enqueue-fail-old-${randomUUID()}.webp`;
      const newImageKey = `enqueue-fail-new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      const { classId } = await createTermAndClass({ image: oldImageKey });
      vi.spyOn(mockJobService, "run").mockRejectedValueOnce(
        new Error("pg-boss enqueue failed"),
      );

      await expect(
        classService.updateClass({
          id: classId,
          image: newImageKey,
          addedSchedules: [],
          updatedSchedules: [],
          deletedSchedules: [],
        }),
      ).rejects.toThrow("pg-boss enqueue failed");

      expect((await classService.getClass(classId)).image).toBe(oldImageKey);
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);
    });

    it("propagates storage failures from the retryable job and recovers on retry", async () => {
      const oldImageKey = `retry-old-${randomUUID()}.webp`;
      const newImageKey = `retry-new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      const { classId } = await createTermAndClass({ image: oldImageKey });
      await classService.updateClass({
        id: classId,
        image: newImageKey,
        addedSchedules: [],
        updatedSchedules: [],
        deletedSchedules: [],
      });

      const registeredJob = jobsByName.get(DELETE_IMAGE_JOB_NAME);
      expect(registeredJob?.retryOpts?.retryLimit).toBeGreaterThan(0);
      expect(registeredJob?.retryOpts?.retryBackoff).toBe(true);

      const deleteSpy = vi
        .spyOn(mockImageService, "deleteImage")
        .mockRejectedValueOnce(new Error("MinIO temporarily unavailable"));

      await expect(
        deleteImageJob.handler(
          { imageKey: oldImageKey },
          { container: scope.container, cradle: scope.container.cradle },
        ),
      ).rejects.toThrow("MinIO temporarily unavailable");
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);

      await expect(
        deleteImageJob.handler(
          { imageKey: oldImageKey },
          { container: scope.container, cradle: scope.container.cradle },
        ),
      ).resolves.toBeUndefined();
      expect(deleteSpy).toHaveBeenCalledTimes(2);
      expect(mockImageService.storedImages.has(oldImageKey)).toBe(false);
      expect(mockImageService.storedImages.has(newImageKey)).toBe(true);
    });

    it("executes superseded image deletion end-to-end through real pg-boss after commit and suppresses on rollback", async () => {
      const e2eScope = scope.container.createScope();
      const realJobService = new JobService({
        container: e2eScope,
        env: { ...env, NODE_ENV: "development" as const },
      });
      e2eScope.register({
        jobService: asValue<IJobService>(realJobService),
      });
      const realClassService = e2eScope.resolve<IClassService>("classService");

      const oldImageKey = `e2e-old-${randomUUID()}.webp`;
      const newImageKey = `e2e-new-${randomUUID()}.webp`;
      mockImageService.simulateUpload(oldImageKey);
      mockImageService.simulateUpload(newImageKey);

      try {
        await realJobService.start();
        const { classId } = await createTermAndClass({ image: oldImageKey });

        // Validation failure rolls back both DB and any cleanup job
        await expect(
          realClassService.updateClass({
            id: classId,
            image: newImageKey,
            addedSchedules: [
              {
                localStartTime: Temporal.PlainTime.from("12:00:00"),
                localEndTime: Temporal.PlainTime.from("13:00:00"),
                volunteerUserIds: [instructorId],
                preferredVolunteerCount: 1,
                instructorUserIds: [instructorId],
                rule: { type: "single", extraDates: ["2026-07-20"] },
              },
            ],
            updatedSchedules: [],
            deletedSchedules: [],
          }),
        ).rejects.toThrow(
          "All assigned volunteers must have the volunteer role",
        );

        const [pendingAfterRollback] = await scope.db.execute<{
          count: number;
        }>(
          sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = ${DELETE_IMAGE_JOB_NAME} AND data->>'imageKey' = ${oldImageKey}`,
        );
        expect(pendingAfterRollback?.count).toBe(0);
        expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);

        // Enqueueing inside a transaction that then aborts rolls back the inserted pg-boss job
        await expect(
          scope.db.transaction(async (tx) => {
            await realJobService.run(
              DELETE_IMAGE_JOB_NAME,
              { imageKey: oldImageKey },
              { transaction: tx },
            );
            throw new Error("abort after enqueue");
          }),
        ).rejects.toThrow("abort after enqueue");

        const [pendingAfterAbortedEnqueue] = await scope.db.execute<{
          count: number;
        }>(
          sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = ${DELETE_IMAGE_JOB_NAME} AND data->>'imageKey' = ${oldImageKey}`,
        );
        expect(pendingAfterAbortedEnqueue?.count).toBe(0);
        expect(mockImageService.storedImages.has(oldImageKey)).toBe(true);

        // Committed replacement delivers job to pg-boss worker and deletes oldImageKey
        await realClassService.updateClass({
          id: classId,
          image: newImageKey,
          addedSchedules: [],
          updatedSchedules: [],
          deletedSchedules: [],
        });

        const deadline = Date.now() + 10_000;
        while (
          mockImageService.storedImages.has(oldImageKey) &&
          Date.now() < deadline
        ) {
          await new Promise((r) => setTimeout(r, 100));
        }

        expect(mockImageService.storedImages.has(oldImageKey)).toBe(false);
        expect(mockImageService.storedImages.has(newImageKey)).toBe(true);
      } finally {
        await realJobService.stop().catch(() => undefined);
        await e2eScope.dispose().catch(() => undefined);
        await scope.db.execute(sql`DROP SCHEMA IF EXISTS pgboss CASCADE`);
      }
    });
  });
});
