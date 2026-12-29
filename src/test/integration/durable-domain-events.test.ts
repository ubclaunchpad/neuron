import { UpdateTermInput } from "@/models/api/term";
import { UpdateClass } from "@/models/api/class";
import { randomUUID } from "crypto";
import { asClass, asValue, createContainer, InjectionMode } from "awilix";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgBoss } from "pg-boss";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { jsDateToInstant } from "@/server/lib/temporal";
import type { NeuronContainer, NeuronCradle } from "@/server/api/di-container";
import type { Drizzle, Transaction } from "@/server/db";
import * as schema from "@/server/db/schema";
import {
  course,
  coverageRequest,
  notification,
  notificationEvent,
  notificationPreference,
  schedule,
  shift,
  shiftAttendance,
  term,
  user,
  volunteer,
  volunteerToSchedule,
} from "@/server/db/schema";
import {
  notifyScheduleAssignmentJob,
  NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
  type ScheduleAssignmentChange,
} from "@/server/jobs/definitions/notify-schedule-assignment.job";
import { shiftReminderKey } from "@/server/services/entity/shiftQueries";
import { checkShiftNotificationsJob } from "@/server/jobs/definitions/check-shift-notifications.job";
import {
  enqueueShiftNotificationChecksJob,
  SHIFT_CHECK_HORIZON,
  SHIFT_NO_CHECKIN_LOOKBACK,
  SHIFT_REMINDER_LEAD,
} from "@/server/jobs/definitions/enqueue-shift-notification-checks.job";
import {
  processNotificationJob,
  type ProcessNotificationPayload,
} from "@/server/jobs/definitions/process-notification.job";
import {
  sendEmailJob,
  type SendEmailPayload,
} from "@/server/jobs/definitions/send-email.job";
import { describeShiftStart } from "@/server/notifications/registry";
import {
  ClassService,
  type IClassService,
} from "@/server/services/entity/classService";
import {
  CoverageService,
  type ICoverageService,
} from "@/server/services/entity/coverageService";
import {
  ShiftService,
  type IShiftService,
} from "@/server/services/entity/shiftService";
import {
  TermService,
  type ITermService,
} from "@/server/services/entity/termService";
import {
  UserService,
  type IUserService,
} from "@/server/services/entity/userService";
import {
  VolunteerService,
  type IVolunteerService,
} from "@/server/services/entity/volunteerService";
import { JobService, type IJobService } from "@/server/services/jobService";
import {
  NotificationEventService,
  type INotificationEventService,
} from "@/server/services/notificationEventService";
import {
  NotificationService,
  type INotificationService,
} from "@/server/services/notificationService";
import {
  PreferenceService,
  type IPreferenceService,
} from "@/server/services/preferenceService";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import type { IEmailService } from "@/server/services/emailService";
import type { IImageService } from "@/server/services/imageService";
import { MockCurrentSessionService } from "../mocks/mock-current-session-service";
import { MockEmailService } from "../mocks/mock-email-service";
import { MockImageService } from "../mocks/mock-image-service";

const fixtureYear = Temporal.Now.plainDateISO("UTC").add({ years: 1 }).year;

function createRealEventContainer(db: Drizzle): {
  container: NeuronContainer;
  mockSession: MockCurrentSessionService;
  emailService: MockEmailService;
  jobService: JobService;
} {
  const container = createContainer<NeuronCradle>({
    injectionMode: InjectionMode.PROXY,
    strict: true,
  });

  const mockSession = new MockCurrentSessionService();
  const emailService = new MockEmailService();
  const jobService = new JobService({ container, env });

  container.register({
    env: asValue(env),
    container: asValue(container),
    db: asValue(db),
    session: asValue(undefined),
    headers: asValue(new Headers()),
    currentSessionService: asValue<ICurrentSessionService>(mockSession),
    emailService: asValue<IEmailService>(emailService),
    imageService: asClass<IImageService>(MockImageService).singleton(),
    jobService: asValue<IJobService>(jobService),
    preferenceService: asClass<IPreferenceService>(PreferenceService).scoped(),
    notificationService:
      asClass<INotificationService>(NotificationService).scoped(),
    notificationEventService: asClass<INotificationEventService>(
      NotificationEventService,
    ).scoped(),
    userService: asClass<IUserService>(UserService).singleton(),
    volunteerService: asClass<IVolunteerService>(VolunteerService).singleton(),
    termService: asClass<ITermService>(TermService).scoped(),
    classService: asClass<IClassService>(ClassService).scoped(),
    shiftService: asClass<IShiftService>(ShiftService).scoped(),
    coverageService: asClass<ICoverageService>(CoverageService).scoped(),
  });

  return { container, mockSession, emailService, jobService };
}

describe("durable transactional domain events", () => {
  let conn: postgres.Sql;
  let db: Drizzle;
  let container: NeuronContainer;
  let mockSession: MockCurrentSessionService;
  let emailService: MockEmailService;
  let jobService: JobService;

  let createdUserIds: string[] = [];
  let createdTermIds: string[] = [];
  let createdClassIds: string[] = [];

  let adminId: string;
  let instructorId: string;
  let volunteer1Id: string;
  let volunteer2Id: string;
  let volunteer3Id: string;
  let volunteer4Id: string;

  const boss = (svc: JobService = jobService) =>
    (svc as unknown as { boss: PgBoss }).boss;

  function deferNotificationJobs({ email = false } = {}) {
    const send = boss().send.bind(boss());
    vi.spyOn(boss(), "send").mockImplementation(
      (
        name: string,
        data?: object | null,
        options?: Parameters<PgBoss["send"]>[2],
      ) =>
        send(
          name,
          data,
          name === NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME ||
            name === "jobs.process-notification" ||
            (email && name === "jobs.send-email")
            ? { ...options, startAfter: 3600 }
            : options,
        ),
    );
  }

  async function findNotificationJobs(filter?: {
    type?: string;
    idempotencyKey?: string;
    shiftId?: string;
    coverageRequestId?: string;
  }) {
    const jobs = await boss().findJobs("jobs.process-notification");
    return jobs.filter((job) => {
      const data = job.data as ProcessNotificationPayload;
      if (filter?.type && data.type !== filter.type) return false;
      if (
        filter?.idempotencyKey &&
        data.idempotencyKey !== filter.idempotencyKey
      )
        return false;
      if (filter?.shiftId && data.context?.shiftId !== filter.shiftId)
        return false;
      if (
        filter?.coverageRequestId &&
        data.context?.coverageRequestId !== filter.coverageRequestId
      )
        return false;
      return true;
    });
  }

  async function reminderKey(shiftId: string) {
    const [row] = await db.select().from(shift).where(eq(shift.id, shiftId));
    return shiftReminderKey(shiftId, row!.startAt);
  }

  async function findEmailJobs(filter?: {
    type?: string;
    shiftId?: string;
    coverageRequestId?: string;
    recipientUserId?: string;
  }) {
    const jobs = await boss().findJobs("jobs.send-email");
    return jobs.filter((job) => {
      const data = job.data as SendEmailPayload;
      const notif = data.notification;
      if (filter?.type && notif?.type !== filter.type) return false;
      if (filter?.shiftId && notif?.context?.shiftId !== filter.shiftId)
        return false;
      if (
        filter?.coverageRequestId &&
        notif?.context?.coverageRequestId !== filter.coverageRequestId
      )
        return false;
      if (
        filter?.recipientUserId &&
        notif?.recipientUserId !== filter.recipientUserId
      )
        return false;
      return true;
    });
  }

  async function findShiftCheckJobs(
    shiftId?: string,
    checkType?: "reminder" | "no-checkin",
  ) {
    const jobs = await boss().findJobs("jobs.check-shift-notifications");
    return jobs.filter((job) => {
      const data = job.data as { shiftId?: string; checkType?: string };
      if (shiftId && data.shiftId !== shiftId) return false;
      if (checkType && data.checkType !== checkType) return false;
      return true;
    });
  }

  beforeEach(async () => {
    conn = postgres(env.DATABASE_URL, { max: 8, onnotice: () => undefined });
    db = drizzle(conn, { schema });
    ({ container, mockSession, emailService, jobService } =
      createRealEventContainer(db));

    await jobService.start();
    adminId = randomUUID();
    instructorId = randomUUID();
    volunteer1Id = randomUUID();
    volunteer2Id = randomUUID();
    volunteer3Id = randomUUID();
    volunteer4Id = randomUUID();

    await db.insert(user).values([
      {
        id: adminId,
        name: "Admin",
        lastName: "User",
        email: `admin-${adminId}@test.com`,
        role: "admin",
        status: "active",
        emailVerified: true,
      },
      {
        id: instructorId,
        name: "Inst",
        lastName: "One",
        email: `inst-${instructorId}@test.com`,
        role: "instructor",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer1Id,
        name: "Vol",
        lastName: "One",
        email: `vol1-${volunteer1Id}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer2Id,
        name: "Vol",
        lastName: "Two",
        email: `vol2-${volunteer2Id}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer3Id,
        name: "Vol",
        lastName: "Three",
        email: `vol3-${volunteer3Id}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer4Id,
        name: "Vol",
        lastName: "Four",
        email: `vol4-${volunteer4Id}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
    ]);
    createdUserIds.push(
      adminId,
      instructorId,
      volunteer1Id,
      volunteer2Id,
      volunteer3Id,
      volunteer4Id,
    );

    await db
      .insert(volunteer)
      .values([
        { userId: volunteer1Id },
        { userId: volunteer2Id },
        { userId: volunteer3Id },
        { userId: volunteer4Id },
      ]);

    mockSession.setAsAdmin({ id: adminId, name: "Admin", lastName: "User" });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    try {
      await jobService.stop();
    } catch {
      // Ignore stop errors during cleanup
    }
    await db.execute(sql`DROP SCHEMA IF EXISTS pgboss CASCADE`);
    await db.execute(sql`DELETE FROM notification_event`);
    if (createdClassIds.length > 0) {
      await db.delete(course).where(inArray(course.id, createdClassIds));
      createdClassIds = [];
    }
    if (createdTermIds.length > 0) {
      await db.delete(term).where(inArray(term.id, createdTermIds));
      createdTermIds = [];
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
      createdUserIds = [];
    }
    await container.dispose();
    await conn.end();
  });

  // Staff a published schedule without the class editor's emails.
  async function assignVolunteer(scheduleId: string, volunteerUserId: string) {
    await db.transaction(async (tx) => {
      await tx
        .insert(volunteerToSchedule)
        .values({ scheduleId, volunteerUserId });
      await container.resolve("shiftService").syncUpcomingStaff(scheduleId, tx);
    });
  }

  async function createPublishedClassWithShift(opts?: {
    dates?: string[];
    publishTerm?: boolean;
    includeSecondScheduleForEligibleVolunteer?: boolean;
  }) {
    const termService = container.resolve("termService");
    const classService = container.resolve("classService");

    const termId = await termService.createTerm({
      name: `Durable Term ${randomUUID()}`,
      startDate: `${fixtureYear}-06-01`,
      endDate: `${fixtureYear}-08-31`,
      holidays: [],
    });
    createdTermIds.push(termId);
    if (opts?.publishTerm ?? true) {
      await termService.publishTerm(termId);
    }

    const schedules = [
      {
        localStartTime: Temporal.PlainTime.from("10:00:00"),
        localEndTime: Temporal.PlainTime.from("11:00:00"),
        volunteerUserIds: [volunteer1Id],
        preferredVolunteerCount: 1,
        instructorUserIds: [instructorId],
        rule: {
          type: "single" as const,
          extraDates: opts?.dates ?? [`${fixtureYear}-07-15`],
        },
      },
      ...(opts?.includeSecondScheduleForEligibleVolunteer
        ? [
            {
              localStartTime: Temporal.PlainTime.from("14:00:00"),
              localEndTime: Temporal.PlainTime.from("15:00:00"),
              volunteerUserIds: [volunteer2Id],
              preferredVolunteerCount: 1,
              instructorUserIds: [instructorId],
              rule: {
                type: "single" as const,
                extraDates: [`${fixtureYear}-07-16`],
              },
            },
          ]
        : []),
    ];

    const classId = await classService.createClass({
      termId,
      name: "Memory Class",
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules,
    });
    createdClassIds.push(classId);

    await classService.publishClass(classId);

    const shifts = await db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId));
    shifts.sort((a, b) => Temporal.Instant.compare(a.startAt, b.startAt));
    const primaryShift = shifts[0]!;

    return {
      termId,
      classId,
      shiftId: primaryShift.id,
      scheduleId: primaryShift.scheduleId,
      shifts,
    };
  }

  describe("published schedule jobs", () => {
    it("keeps cancellations private when a hidden term is saved and published", async () => {
      const { termId, shiftId } = await createPublishedClassWithShift({
        publishTerm: false,
      });
      deferNotificationJobs({ email: true });
      const terms = container.cradle.termService;
      const day = `${fixtureYear}-07-15`;
      const request = UpdateTermInput.parse({
        id: termId,
        name: "Summer",
        published: true,
        addedHolidays: [{ startsOn: day, endsOn: day }],
      });
      await expect(terms.updateTerm(request)).rejects.toThrow("Review");
      expect((await terms.getTerm(termId)).published).toBe(false);
      await terms.updateTerm({
        ...request,
        reviewed: await terms.previewTerm(request),
      });
      expect((await terms.getTerm(termId)).published).toBe(true);
      expect(
        (await db.query.shift.findFirst({ where: eq(shift.id, shiftId) }))
          ?.canceled,
      ).toBe(true);
      expect(await findNotificationJobs({ shiftId })).toEqual([]);
    });

    it.each([
      { ends: "now", keep: 0, reason: undefined },
      { ends: "after a shift", keep: 1, reason: "The studio is closed" },
    ])(
      "sends a single summary to staff and admins when a schedule stops $ends",
      async ({ keep, reason }) => {
        const dates = ["15", "22", "29"].map(
          (day) => `${fixtureYear}-07-${day}`,
        );
        const { classId, scheduleId } = await createPublishedClassWithShift({
          dates,
        });
        const cancelled = dates.slice(keep);
        deferNotificationJobs({ email: true });
        const classes = container.cradle.classService;
        const input = UpdateClass.parse({
          id: classId,
          revision: (await classes.getClass(classId)).revision,
          endedSchedules: [{ id: scheduleId, after: dates[keep - 1], reason }],
        });
        await classes.updateClass({
          ...input,
          reviewed: await classes.previewClass(input),
        });
        const jobs = await findNotificationJobs({ type: "shift.cancelled" });
        expect(jobs).toHaveLength(1);
        const payload = jobs[0]!.data as ProcessNotificationPayload;
        expect(payload.context.scheduleChange).toMatchObject({
          schedule: expect.stringContaining("10–11AM Vancouver time"),
          // 10 AM in Vancouver.
          shifts: cancelled.map((date) => ({ startAt: `${date}T17:00:00Z` })),
        });
        await processNotificationJob.handler(payload, {
          container,
          cradle: container.cradle,
        });
        const emails = (await findEmailJobs({ type: "shift.cancelled" })).map(
          (job) => job.data as SendEmailPayload,
        );
        expect(
          emails.map((e) => e.notification?.recipientUserId).sort(),
        ).toEqual([adminId, instructorId, volunteer1Id].sort());
        const scheduleUrl = new URL(
          "/schedule",
          env.NEURON_BASE_URL,
        ).toString();
        for (const { html, text } of emails) {
          expect(html).toContain(`href="${scheduleUrl}"`);
          expect(text).toContain("(Vancouver time)");
          if (reason) expect(text).toContain(reason);
          else expect(text).not.toContain("Reason");
          for (const [i, date] of dates.entries()) {
            const line = `Jul ${date.slice(-2)}, ${fixtureYear} at 10:00 a.m.`;
            if (i < keep) expect(text).not.toContain(line);
            else expect(text).toContain(line);
          }
        }
        // They know from the summary. An assignment email would repeat it.
        expect(
          await boss().findJobs(NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME),
        ).toEqual([]);
      },
    );

    it.each([true, false])(
      "emails staff about a schedule added to a published class (visible = %s)",
      async (publishTerm) => {
        const dates = ["01", "08"].map((day) => `${fixtureYear}-09-${day}`);
        const { classId, scheduleId } = await createPublishedClassWithShift({
          publishTerm,
        });
        deferNotificationJobs();
        const classes = container.cradle.classService;
        const save = async (patch: object) => {
          const { revision } = await classes.getClass(classId);
          const input = UpdateClass.parse({ id: classId, revision, ...patch });
          await classes.updateClass({
            ...input,
            reviewed: await classes.previewClass(input),
          });
        };
        await save({
          addedSchedules: [
            {
              localStartTime: "12:00",
              localEndTime: "13:00",
              effectiveEnd: dates[1],
              preferredVolunteerCount: 1,
              rule: { type: "single", extraDates: dates },
              volunteerUserIds: [volunteer1Id],
              instructorUserIds: [instructorId],
            },
          ],
        });
        const pending = await boss().findJobs(
          NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
        );
        expect(pending).toHaveLength(publishTerm ? 2 : 0);
        if (!publishTerm) return;
        // A later change must not advertise a meeting cancelled before delivery.
        const added = (await classes.getClass(classId)).schedules.find(
          (s) => s.id !== scheduleId,
        )!;
        await save({ endedSchedules: [{ id: added.id, after: dates[0] }] });
        for (const entry of pending)
          await notifyScheduleAssignmentJob.handler(
            entry.data as ScheduleAssignmentChange,
            { container, cradle: container.cradle },
          );
        expect(emailService.sentEmails.map((e) => e.to).sort()).toEqual(
          [
            `vol1-${volunteer1Id}@test.com`,
            `inst-${instructorId}@test.com`,
          ].sort(),
        );
        for (const { text } of emailService.sentEmails) {
          expect(text).toContain("Sep 1");
          expect(text).toContain("12–1PM");
          expect(text).not.toContain("Sep 8");
          expect(text).not.toContain("Jul 15");
        }
      },
    );

    it("sends one assignment per person when staff, times and schedules change together", async () => {
      const date = `${fixtureYear}-09-01`;
      const { classId, scheduleId } = await createPublishedClassWithShift({
        dates: [`${fixtureYear}-07-15`, date],
      });
      deferNotificationJobs();
      const classes = container.cradle.classService;
      const input = UpdateClass.parse({
        id: classId,
        revision: (await classes.getClass(classId)).revision,
        updatedSchedules: [
          {
            id: scheduleId,
            localEndTime: "11:30",
            addedVolunteerUserIds: [volunteer2Id],
            removedVolunteerUserIds: [volunteer1Id],
            removedInstructorUserIds: [instructorId],
          },
        ],
        addedSchedules: [
          {
            effectiveEnd: date,
            localStartTime: "12:00",
            localEndTime: "13:00",
            preferredVolunteerCount: 1,
            rule: { type: "single", extraDates: [date] },
            instructorUserIds: [instructorId],
          },
        ],
      });
      await classes.updateClass({
        ...input,
        reviewed: await classes.previewClass(input),
      });
      const pending = await boss().findJobs(
        NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
      );
      expect(pending).toHaveLength(3);
      expect(pending.map((job) => job.data)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            volunteerUserId: volunteer1Id,
            change: "removed",
          }),
          expect.objectContaining({
            volunteerUserId: volunteer2Id,
            change: "added",
          }),
          expect.objectContaining({
            instructorUserId: instructorId,
            addedDates: [date],
          }),
        ]),
      );
    });

    it("emails both sides of each handoff when a schedule stops, even when routine notices are disabled", async () => {
      const dates = ["15", "22"].map((day) => `${fixtureYear}-07-${day}`);
      const { classId, scheduleId, shifts } =
        await createPublishedClassWithShift({ dates });
      const { classService: classes, coverageService: coverage } =
        container.cradle;
      const context = { container, cradle: container.cradle };
      const send = boss().send.bind(boss());
      vi.spyOn(boss(), "send").mockImplementation(
        (
          name: string,
          data?: object | null,
          options?: Parameters<PgBoss["send"]>[2],
        ) => send(name, data, { ...options, startAfter: 3600 }),
      );
      await db.insert(notificationPreference).values(
        [adminId, instructorId, volunteer1Id, volunteer2Id, volunteer3Id].map(
          (userId) => ({
            userId,
            channel: "email" as const,
            type: "shift.cancelled",
            enabled: false,
          }),
        ),
      );
      const coverers = [volunteer2Id, volunteer3Id];
      for (const [i, s] of shifts.entries()) {
        const request = await coverage.createCoverageRequest(volunteer1Id, {
          shiftId: s.id,
          category: "health",
          details: "Private reason",
        });
        await coverage.fulfillCoverageRequest(coverers[i]!, request);
      }
      const edit = UpdateClass.parse({
        id: classId,
        revision: (await classes.getClass(classId)).revision,
        endedSchedules: [{ id: scheduleId, reason: "The studio is closed." }],
      });
      const reviewed = await classes.previewClass(edit);
      expect(
        reviewed.changes[0]?.shifts.map((s) => s.coveredBy.length),
      ).toEqual([1, 1]);
      await classes.updateClass({ ...edit, reviewed });
      const jobs = await findNotificationJobs({ type: "shift.cancelled" });
      expect(jobs).toHaveLength(3);
      for (const job of jobs) {
        await processNotificationJob.handler(
          job.data as ProcessNotificationPayload,
          context,
        );
        await processNotificationJob.handler(
          job.data as ProcessNotificationPayload,
          context,
        );
      }
      const emails = await findEmailJobs({ type: "shift.cancelled" });
      // The requester also staffs the schedule, so the summary reaches them too.
      expect(emails).toHaveLength(6);
      // Only the notice about a covered shift says what happens to coverage.
      for (const { data } of emails) {
        const { notification, text } = data as SendEmailPayload;
        if (!notification?.context.scheduleChange) continue;
        expect(text).toContain("The studio is closed.");
        expect(text).not.toContain("coverage");
      }
      for (const [i, s] of shifts.entries()) {
        const personal = emails
          .map((job) => job.data as SendEmailPayload)
          .filter(
            (e) =>
              e.notification?.context.shiftId === s.id &&
              !e.notification.context.scheduleChange,
          );
        expect(
          personal.map((e) => e.notification!.recipientUserId).sort(),
        ).toEqual([volunteer1Id, coverers[i]!].sort());
        for (const email of personal) {
          expect(email.text).toContain("The studio is closed.");
          expect(email.text).toContain("coverage");
          expect(email.text).not.toContain("Private reason");
          await sendEmailJob.handler(email, context);
        }
      }
      expect(emailService.sentEmails).toHaveLength(4);
      expect(
        (await db.select().from(coverageRequest)).every(
          (row) => row.status === "cancelled",
        ),
      ).toBe(true);
      for (const userId of [
        adminId,
        instructorId,
        volunteer1Id,
        volunteer2Id,
        volunteer3Id,
      ]) {
        const window = await container.cradle.shiftService.listWindow({
          cursor: `${fixtureYear}-07`,
          userId,
          courseId: classId,
        });
        expect(window.shifts).toHaveLength(0);
      }
    });

    it("rolls back moved shifts and their notices when an assignment enqueue fails, then commits exactly once", async () => {
      const { classId, scheduleId, shiftId } =
        await createPublishedClassWithShift();
      const classes = container.cradle.classService;
      const input = UpdateClass.parse({
        id: classId,
        revision: (await classes.getClass(classId)).revision,
        updatedSchedules: [{ id: scheduleId, localStartTime: "10:15" }],
      });
      const [request] = await db
        .insert(coverageRequest)
        .values({
          shiftId,
          requestingVolunteerUserId: volunteer1Id,
          coveredByVolunteerUserId: volunteer2Id,
          category: "other",
          details: "Private",
          status: "resolved",
          version: 2,
        })
        .returning();
      const [before] = await db
        .select()
        .from(shift)
        .where(eq(shift.id, shiftId));
      input.reviewed = await classes.previewClass(input);
      const send = boss().send.bind(boss());
      let fail = true;
      const sent: string[] = [];
      vi.spyOn(boss(), "send").mockImplementation(
        async (
          name: string,
          data?: object | null,
          options?: Parameters<PgBoss["send"]>[2],
        ) => {
          const id = await send(name, data, { ...options, startAfter: 3600 });
          sent.push(name);
          if (fail && name === "jobs.notify-schedule-assignment")
            throw new Error("failed after enqueue");
          return id;
        },
      );
      await expect(classes.updateClass(input)).rejects.toThrow(
        "failed after enqueue",
      );
      expect(sent).toContain("jobs.process-notification");
      expect(
        await db.query.coverageRequest.findFirst({
          where: eq(coverageRequest.id, request!.id),
        }),
      ).toEqual(request);
      expect(await findNotificationJobs({ shiftId })).toHaveLength(0);
      expect(
        await boss().findJobs("jobs.notify-schedule-assignment"),
      ).toHaveLength(0);
      const shiftsNow = () =>
        db.select().from(shift).where(eq(shift.courseId, classId));
      expect(await shiftsNow()).toEqual([before]);
      fail = false;
      await classes.updateClass(input);
      await expect(classes.updateClass(input)).rejects.toThrow("Reload");
      expect(
        await findNotificationJobs({ shiftId, type: "shift.moved" }),
      ).toHaveLength(1);
      expect(
        await db.query.coverageRequest.findFirst({
          where: eq(coverageRequest.id, request!.id),
        }),
      ).toEqual(request);
      expect(
        await boss().findJobs("jobs.notify-schedule-assignment"),
      ).toHaveLength(2);
      expect(await shiftsNow()).toEqual([
        { ...before, startAt: before!.startAt.add({ minutes: 15 }) },
      ]);
    });
    it("moves covered shifts, tells both sides once and drops the notice if they move again", async () => {
      const dates = ["15", "22"].map((day) => `${fixtureYear}-07-${day}`);
      const { classId, scheduleId, shifts } =
        await createPublishedClassWithShift({ dates });
      const { classService: classes, coverageService: coverage } =
        container.cradle;
      const context = { container, cradle: container.cradle };
      const requestId = await coverage.createCoverageRequest(volunteer1Id, {
        shiftId: shifts[0]!.id,
        category: "health",
        details: "Private reason",
      });
      await coverage.fulfillCoverageRequest(volunteer2Id, requestId);
      // They can't opt out of news about a shift they agreed to cover.
      await db.insert(notificationPreference).values({
        userId: volunteer2Id,
        channel: "email",
        type: "shift.moved",
        enabled: false,
      });
      deferNotificationJobs({ email: true });
      const change = async (localStartTime: string, localEndTime: string) => {
        const request = UpdateClass.parse({
          id: classId,
          revision: (await classes.getClass(classId)).revision,
          updatedSchedules: [{ id: scheduleId, localStartTime, localEndTime }],
        });
        const reviewed = await classes.previewClass(request);
        await classes.updateClass({ ...request, reviewed });
        return reviewed;
      };
      const reviewed = await change("10:00", "11:30");
      expect(reviewed).toMatchObject({
        notifies: true,
        changes: [{ kind: "move", shifts: dates.map((date) => ({ date })) }],
      });
      expect(
        reviewed.changes[0]?.shifts.map((s) => s.coveredBy.length),
      ).toEqual([1, 0]);

      expect(await findNotificationJobs({ type: "shift.cancelled" })).toEqual(
        [],
      );
      const [moved, ...others] = await findNotificationJobs({
        type: "shift.moved",
      });
      expect(others).toEqual([]);
      const payload = moved!.data as ProcessNotificationPayload;
      expect(payload.audience).toEqual({ kind: "user", userId: volunteer2Id });
      await processNotificationJob.handler(payload, context);
      const [email] = await findEmailJobs({ type: "shift.moved" });
      const { text } = email!.data as SendEmailPayload;
      expect(text).toContain("10:00 a.m. – 11:30 a.m.");
      expect(text).toContain("Previously 10:00 a.m. – 11:00 a.m.");
      expect(text).not.toContain("Private reason");

      const assignments = await boss().findJobs(
        NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
      );
      expect(assignments.map((job) => job.data)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            volunteerUserId: volunteer1Id,
            change: "changed",
            changedFrom: dates[0],
          }),
          expect.objectContaining({
            instructorUserId: instructorId,
            change: "changed",
            changedFrom: dates[0],
          }),
        ]),
      );
      expect(assignments).toHaveLength(2);

      // The coverage carries over to the new time.
      expect(await coverage.getCoverageRequestById(requestId)).toMatchObject({
        status: "resolved",
        shift: { id: shifts[0]!.id, canceled: false },
      });

      // Replay the first notice as if it were still queued.
      await db
        .delete(notificationEvent)
        .where(eq(notificationEvent.type, "shift.moved"));
      await db.delete(notification).where(eq(notification.type, "shift.moved"));
      // Only the end changes, so the start still matches.
      await change("10:00", "12:00");
      await processNotificationJob.handler(payload, context);
      expect(await db.select().from(notification)).toEqual([]);
      // So does the email that was already waiting to go out.
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails).toEqual([]);
    });
    it("keeps coverage requests and their notices on a moved shift's time", async () => {
      const { classId, scheduleId, shiftId, shifts } =
        await createPublishedClassWithShift();
      const { startAt, endAt } = shifts[0]!;
      const { classService: classes, coverageService: coverage } =
        container.cradle;
      const context = { container, cradle: container.cradle };
      deferNotificationJobs({ email: true });
      const requestId = await coverage.createCoverageRequest(volunteer1Id, {
        shiftId,
        category: "health",
        details: "Private reason",
      });
      const move = async (localStartTime: string, localEndTime: string) => {
        const request = UpdateClass.parse({
          id: classId,
          revision: (await classes.getClass(classId)).revision,
          updatedSchedules: [{ id: scheduleId, localStartTime, localEndTime }],
        });
        await classes.updateClass({
          ...request,
          reviewed: await classes.previewClass(request),
        });
      };
      await move("13:00", "14:00");

      // Queued before the move, so it was written for 10 AM.
      const [job] = await findNotificationJobs({ type: "coverage.requested" });
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );
      const [email] = await findEmailJobs({ type: "coverage.requested" });
      const { text } = email!.data as SendEmailPayload;
      expect(text).toContain("1:00 p.m.");
      expect(text).not.toContain("10:00 a.m.");
      // The email can wait through another move.
      await move("14:00", "15:00");
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails).toHaveLength(1);
      expect(emailService.sentEmails[0]?.text).toContain("2:00 p.m.");

      // A volunteer who agreed to the old time isn't held to the new one.
      const cover = (
        agreedTo: Parameters<typeof coverage.fulfillCoverageRequest>[2],
      ) => coverage.fulfillCoverageRequest(volunteer2Id, requestId, agreedTo);
      await expect(cover({ startAt, endAt })).rejects.toThrow(
        "moved to another time",
      );
      await cover({
        startAt: startAt.add({ hours: 4 }),
        endAt: endAt.add({ hours: 4 }),
      });
      expect(await coverage.getCoverageRequestById(requestId)).toMatchObject({
        status: "resolved",
      });
    });
    it("skips a missed check-in planned for an earlier end", async () => {
      const { shiftId, shifts } = await createPublishedClassWithShift();
      const { endAt } = shifts[0]!;
      const context = { container, cradle: container.cradle };
      deferNotificationJobs();
      const check = (end: Temporal.Instant) =>
        checkShiftNotificationsJob.handler(
          { shiftId, checkType: "no-checkin", endAt: end.toString() },
          context,
        );
      await check(endAt.subtract({ hours: 1 }));
      expect(await findNotificationJobs({ shiftId })).toEqual([]);
      await check(endAt);
      expect(
        await findNotificationJobs({ shiftId, type: "shift.no-checkin" }),
      ).toHaveLength(1);
    });
    it("reminds people again when a shift moves after its reminder", async () => {
      await boss().offWork("jobs.check-shift-notifications");
      const { shiftId } = await createPublishedClassWithShift();
      const context = { container, cradle: container.cradle };
      deferNotificationJobs();
      // Start the shift soon, then let a schedule edit move it.
      const soon = Temporal.Now.instant().add({ minutes: 30 });
      const local = soon.toZonedDateTimeISO(NEURON_TIMEZONE);
      const [row] = await db
        .update(shift)
        .set({
          startAt: soon,
          endAt: soon.add({ hours: 1 }),
          date: local.toPlainDate().toString(),
        })
        .where(eq(shift.id, shiftId))
        .returning();
      const check = async () => {
        await enqueueShiftNotificationChecksJob.handler({}, context);
        return findShiftCheckJobs(shiftId, "reminder");
      };
      const [first] = await check();
      const payload = first!.data as { shiftId: string; checkType: "reminder" };
      await checkShiftNotificationsJob.handler(payload, context);
      const firstKey = await reminderKey(shiftId);
      expect(
        await findNotificationJobs({ idempotencyKey: firstKey }),
      ).toHaveLength(1);

      const { startAt, endAt } = row!;
      await container.cradle.shiftService.moveShifts(
        [
          {
            id: shiftId,
            startAt: startAt.add({ seconds: 30 }),
            endAt: endAt.add({ seconds: 30 }),
            previousStartAt: startAt,
            previousEndAt: endAt,
          },
        ],
        db as unknown as Transaction,
      );
      const checks = await check();
      expect(checks).toHaveLength(2);
      // The check timed for the old start has nothing left to say.
      await checkShiftNotificationsJob.handler(payload, context);
      expect(
        await findNotificationJobs({ type: "shift.reminder" }),
      ).toHaveLength(1);
      await checkShiftNotificationsJob.handler(
        checks.find((job) => job.id !== first!.id)!.data as typeof payload,
        context,
      );
      expect(await reminderKey(shiftId)).not.toBe(firstKey);
      expect(
        await findNotificationJobs({
          idempotencyKey: await reminderKey(shiftId),
        }),
      ).toHaveLength(1);
    });
    it("drops pending reminders and rolling-horizon checks after an end-only change", async () => {
      const { classId, scheduleId, shiftId } =
        await createPublishedClassWithShift();
      const context = { container, cradle: container.cradle };
      deferNotificationJobs({ email: true });
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      const [job] = await findNotificationJobs({
        shiftId,
        type: "shift.reminder",
      });
      expect(job).toBeDefined();
      const upcoming = Temporal.Now.instant().add({ minutes: 35 });
      await db
        .update(shift)
        .set({ startAt: upcoming, endAt: upcoming.add({ hours: 1 }) })
        .where(eq(shift.id, shiftId));
      const classes = container.cradle.classService;
      const end = UpdateClass.parse({
        id: classId,
        revision: (await classes.getClass(classId)).revision,
        endedSchedules: [{ id: scheduleId }],
      });
      await classes.updateClass({
        ...end,
        reviewed: await classes.previewClass(end),
      });
      await enqueueShiftNotificationChecksJob.handler({}, context);
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );
      expect(await findShiftCheckJobs(shiftId)).toHaveLength(0);
      expect(
        await findNotificationJobs({ shiftId, type: "shift.reminder" }),
      ).toHaveLength(1);
      expect(
        await findEmailJobs({ shiftId, type: "shift.reminder" }),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.reminder")),
      ).toHaveLength(0);
    });
  });

  describe("commit boundary", () => {
    it("derives only the checking-in volunteer's request as unavailable and prevents further claims", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift({
        includeSecondScheduleForEligibleVolunteer: true,
      });
      deferNotificationJobs();
      const shifts = container.resolve("shiftService");
      const coverage = container.resolve("coverageService");
      const input = { shiftId, category: "conflict", details: "Exam" } as const;
      const first = await coverage.createCoverageRequest(volunteer1Id, input);
      await assignVolunteer(scheduleId, volunteer2Id);

      const second = await coverage.createCoverageRequest(volunteer2Id, input);
      const startAt = Temporal.Now.instant().add({ minutes: 5 });
      await db
        .update(shift)
        .set({ startAt, endAt: startAt.add({ hours: 1 }) })
        .where(eq(shift.id, shiftId));
      mockSession.setAsVolunteer({ id: volunteer1Id });
      await shifts.checkIn(shiftId, volunteer1Id);
      expect(await coverage.getCoverageRequestById(first)).toMatchObject({
        status: "open",
        requesterCheckedIn: true,
      });
      await expect(
        coverage.cancelCoverageRequest(volunteer1Id, first),
      ).rejects.toThrow("already checked in");
      expect(await shifts.getShiftById(shiftId, volunteer1Id)).toHaveProperty(
        "coverageRequest.requesterCheckedIn",
        true,
      );
      for (const key of [
        `coverage-requested-${first}-v1`,
        `coverage-available-${first}-v1`,
      ]) {
        const [queued] = await findNotificationJobs({ idempotencyKey: key });
        expect(queued).toBeDefined();
        await processNotificationJob.handler(
          queued!.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
      }
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.sourceId, first)),
      ).toHaveLength(0);
      const upcoming = await coverage.listCoverageRequests({
        status: "open",
        from: Temporal.Now.instant(),
      });
      expect(upcoming.data.map((r) => r.id)).not.toContain(first);
      const past = await coverage.listCoverageRequests({
        pastOnly: true,
      });
      expect(past.data.map((r) => r.id)).toContain(first);
      // A chosen last day still applies to a shift that hasn't started.
      const pastUntilNow = await coverage.listCoverageRequests({
        pastOnly: true,
        to: Temporal.Now.instant(),
      });
      expect(pastUntilNow.data.map((r) => r.id)).not.toContain(first);
      await expect(
        coverage.createCoverageRequest(volunteer1Id, input),
      ).rejects.toThrow("already checked in");
      mockSession.setAsVolunteer({ id: volunteer3Id });
      await expect(
        coverage.fulfillCoverageRequest(volunteer3Id, first),
      ).rejects.toThrow("already checked in");
      await coverage.fulfillCoverageRequest(volunteer3Id, second);
      await expect(
        coverage.createCoverageRequest(volunteer3Id, input),
      ).rejects.toThrow("assigned to volunteer");
      // A replacement later added to the regular schedule must still be unable
      // to relinquish the occurrence they took. Exercise the explicit guard.
      await assignVolunteer(scheduleId, volunteer3Id);
      await expect(
        coverage.createCoverageRequest(volunteer3Id, input),
      ).rejects.toThrow("You cannot request coverage for a shift you took.");
      mockSession.setAsAdmin({ id: adminId });
      await shifts.cancelShift({ shiftId, cancelReason: "Snow" });
      expect(await coverage.getCoverageRequestById(first)).toMatchObject({
        status: "cancelled",
        requesterCheckedIn: true,
      });
      expect(await coverage.getCoverageRequestById(second)).toMatchObject({
        status: "cancelled",
        requestingVolunteer: { id: volunteer2Id },
        coveringVolunteer: { id: volunteer3Id },
      });
      for (const viewer of [volunteer2Id, volunteer3Id]) {
        const detail = await shifts.getShiftById(shiftId, viewer);
        expect(detail.cancelReason).toBe("Snow");
        expect(detail.cancelledByUser?.id).toBe(adminId);
      }
      expect(
        (await shifts.getShiftById(shiftId, volunteer4Id)).cancelReason,
      ).toBeUndefined();
    });

    it("enforces the short-shift end and inclusive 30 minute check-in boundary", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const shifts = container.resolve("shiftService");
      mockSession.setAsVolunteer({ id: volunteer1Id });
      const startAt = Temporal.Now.instant().round({ smallestUnit: "second" });
      await db
        .update(shift)
        .set({ startAt, endAt: startAt.add({ minutes: 10 }) })
        .where(eq(shift.id, shiftId));
      const clock = vi
        .spyOn(Temporal.Now, "instant")
        .mockReturnValue(startAt.add({ minutes: 10 }));
      try {
        await expect(shifts.checkIn(shiftId, volunteer1Id)).rejects.toThrow(
          "not allowed",
        );
        await db
          .update(shift)
          .set({ endAt: startAt.add({ hours: 1 }) })
          .where(eq(shift.id, shiftId));
        clock.mockReturnValue(startAt.add({ minutes: 30 }));
        expect((await shifts.checkIn(shiftId, volunteer1Id)).status).toBe(
          "late",
        );
        clock.mockReturnValue(startAt.add({ minutes: 30, seconds: 1 }));
        await expect(shifts.checkIn(shiftId, volunteer1Id)).rejects.toThrow(
          "not allowed",
        );
      } finally {
        clock.mockRestore();
      }
    });

    it("keeps coverage reasons private and closes cancelled shifts to volunteer actions", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const shifts = container.resolve("shiftService");
      const coverage = container.resolve("coverageService");
      mockSession.setAsVolunteer({ id: volunteer1Id });
      const id = await coverage.createCoverageRequest(volunteer1Id, {
        shiftId,
        category: "conflict",
        details: "Exam",
      });
      const personal = await shifts.getShiftById(shiftId, volunteer1Id);
      const list = await shifts.listWindow({
        cursor: `${fixtureYear}-07`,
        userId: volunteer1Id,
      });
      for (const view of [
        personal,
        list.shifts.find((s) => s.id === shiftId),
      ]) {
        expect(view).toHaveProperty("coverageRequest.id", id);
        expect(view).not.toHaveProperty("coverageRequest.category");
      }
      mockSession.setAsAdmin({ id: adminId });
      expect(await shifts.getShiftById(shiftId, adminId)).toHaveProperty(
        "coverageRequests.0.category",
        "conflict",
      );
      await shifts.cancelShift({ shiftId, cancelReason: "Weather" });
      expect(await coverage.getCoverageRequestById(id)).toMatchObject({
        status: "cancelled",
        shift: { canceled: true },
      });
      const past = await coverage.listCoverageRequests({
        pastOnly: true,
      });
      expect(past.data.map((r) => r.id)).not.toContain(id);
      for (const viewer of [adminId, volunteer1Id, instructorId]) {
        expect((await shifts.getShiftById(shiftId, viewer)).cancelReason).toBe(
          "Weather",
        );
      }
      mockSession.setAsVolunteer({ id: volunteer2Id });
      const unrelated = await shifts.getShiftById(shiftId, volunteer2Id);
      expect(unrelated.cancelReason).toBeUndefined();
      expect(unrelated.cancelledByUser).toBeUndefined();
      mockSession.setAsVolunteer({ id: volunteer1Id });
      expect((await coverage.getCoverageRequestById(id)).shift.canceled).toBe(
        true,
      );
      expect((await coverage.listCoverageRequests({})).data).toEqual([]);
      await expect(
        coverage.cancelCoverageRequest(volunteer1Id, id),
      ).rejects.toThrow("cancelled shift");
      await expect(shifts.checkIn(shiftId, volunteer1Id)).rejects.toThrow(
        "cancelled shift",
      );
    });

    it("edits and clears only a cancelled shift's note without repeating the cancellation", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const service = container.resolve("shiftService");
      const edit = (cancelReason: string) =>
        service.updateCancellationReason({ shiftId, cancelReason });
      await expect(edit("Weather")).rejects.toThrow("Only cancelled shifts");
      await service.cancelShift({ shiftId, cancelReason: "Weather" });
      const read = async () =>
        (await db.select().from(shift).where(eq(shift.id, shiftId)))[0];
      const original = await read();
      const notify = vi.spyOn(
        container.resolve("notificationEventService"),
        "notifyShiftCancelled",
      );
      await edit("  Snow closure  ");
      expect(await read()).toEqual({
        ...original,
        cancelReason: "Snow closure",
      });
      await edit("  ");
      expect(await read()).toEqual({ ...original, cancelReason: null });
      expect(notify).not.toHaveBeenCalled();
    });

    it("rolls back shift cancellation if notification enqueue fails, then succeeds idempotently on retry", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const shiftService = container.resolve("shiftService");

      // Inject failure on pg-boss notification enqueue inside cancelShift.
      vi.spyOn(boss(), "send").mockRejectedValueOnce(
        new Error("queue enqueue failed"),
      );

      await expect(
        shiftService.cancelShift({ shiftId, cancelReason: "Instructor sick" }),
      ).rejects.toThrow("queue enqueue failed");

      // Shift remains uncanceled and no notification job exists.
      const [afterFailure] = await db
        .select()
        .from(shift)
        .where(eq(shift.id, shiftId));
      expect(afterFailure?.canceled).toBe(false);
      expect(
        await findNotificationJobs({
          idempotencyKey: `shift-cancelled-${shiftId}`,
        }),
      ).toHaveLength(0);

      // Retry now commits cancellation and enqueues shift.cancelled atomically.
      await shiftService.cancelShift({
        shiftId,
        cancelReason: "Instructor sick",
      });
      // Subsequent retry returns early without duplicating the notification job.
      await shiftService.cancelShift({
        shiftId,
        cancelReason: "Instructor sick",
      });

      const [afterCommit] = await db
        .select()
        .from(shift)
        .where(eq(shift.id, shiftId));
      expect(afterCommit?.canceled).toBe(true);
      expect(
        await findNotificationJobs({
          idempotencyKey: `shift-cancelled-${shiftId}`,
        }),
      ).toHaveLength(1);

      await vi.waitFor(
        async () => {
          const notifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "shift.cancelled"));
          expect(notifs).toHaveLength(3);
          expect(emailService.sentEmails).toHaveLength(3);
          expect(
            await db
              .select()
              .from(notificationEvent)
              .where(
                eq(notificationEvent.eventKey, `shift-cancelled-${shiftId}`),
              ),
          ).toHaveLength(1);
        },
        { timeout: 10_000 },
      );
    });

    it("does not eagerly enqueue shift check jobs on createShift or publishClass, and serializes/rolls back publication", async () => {
      const { scheduleId } = await createPublishedClassWithShift();
      expect(await findShiftCheckJobs()).toHaveLength(0);

      const shiftService = container.resolve("shiftService");
      const startAt = Temporal.Instant.from(`${fixtureYear}-08-10T10:00:00Z`);
      const endAt = Temporal.Instant.from(`${fixtureYear}-08-10T11:00:00Z`);
      await shiftService.createShift({
        scheduleId,
        date: Temporal.PlainDate.from(`${fixtureYear}-08-10`),
        startAt,
        endAt,
      });
      expect(await findShiftCheckJobs()).toHaveLength(0);

      // Class publication rolling back mid-batch leaves neither published flag, shifts, nor jobs.
      const termService = container.resolve("termService");
      const classService = container.resolve("classService");
      const rollbackTermId = await termService.createTerm({
        name: `Rollback Term ${randomUUID()}`,
        startDate: `${fixtureYear}-06-01`,
        endDate: `${fixtureYear}-08-31`,
        holidays: [],
      });
      createdTermIds.push(rollbackTermId);
      const rollbackClassId = await classService.createClass({
        termId: rollbackTermId,
        name: "Rollback Publish Class",
        lowerLevel: 1,
        upperLevel: 2,
        category: "literacy",
        schedules: [
          {
            localStartTime: Temporal.PlainTime.from("10:00:00"),
            localEndTime: Temporal.PlainTime.from("11:00:00"),
            volunteerUserIds: [volunteer1Id],
            preferredVolunteerCount: 1,
            instructorUserIds: [instructorId],
            rule: {
              type: "single",
              extraDates: [`${fixtureYear}-08-12`, `${fixtureYear}-08-13`],
            },
          },
        ],
      });
      createdClassIds.push(rollbackClassId);

      // Fail inside publishClass once its shifts are written.
      const realCreateShifts = shiftService.createShifts.bind(shiftService);
      const createSpy = vi
        .spyOn(shiftService, "createShifts")
        .mockImplementation(async (...args) => {
          expect(await realCreateShifts(...args)).toHaveLength(2);
          throw new Error("publish shift creation failure");
        });

      await expect(classService.publishClass(rollbackClassId)).rejects.toThrow(
        "publish shift creation failure",
      );
      await expect(classService.publishAllClasses()).rejects.toThrow(
        "Failed to publish 1 of 1 classes.",
      );
      createSpy.mockRestore();

      const [unpublishedCourse] = await db
        .select({ published: course.published })
        .from(course)
        .where(eq(course.id, rollbackClassId));
      expect(unpublishedCourse?.published).toBe(false);
      expect(
        await db
          .select()
          .from(shift)
          .where(eq(shift.courseId, rollbackClassId)),
      ).toHaveLength(0);
      expect(await findShiftCheckJobs()).toHaveLength(0);

      let notifyEditReady!: (pid: number) => void;
      const editReady = new Promise<number>((resolve) => {
        notifyEditReady = resolve;
      });
      let releaseEdit!: () => void;
      const canCommitEdit = new Promise<void>((resolve) => {
        releaseEdit = resolve;
      });
      const edit = db.transaction(async (tx) => {
        await tx
          .select({ id: course.id })
          .from(course)
          .where(eq(course.id, rollbackClassId))
          .for("update");
        const [backend] = await tx.execute<{ pid: number }>(
          sql`select pg_backend_pid() as pid`,
        );
        notifyEditReady(backend!.pid);
        await canCommitEdit;
        await tx
          .update(schedule)
          .set({ durationMinutes: 120 })
          .where(eq(schedule.courseId, rollbackClassId));
      });
      const editingPid = await editReady;
      const publish = Promise.all([
        classService.publishClass(rollbackClassId),
        classService.publishClass(rollbackClassId),
      ]);
      try {
        await vi.waitFor(async () => {
          const [result] = await db.execute<{ blocked: boolean }>(
            sql`select exists (
              select 1 from pg_stat_activity
              where ${editingPid} = any(pg_blocking_pids(pid))
            ) as blocked`,
          );
          expect(result?.blocked).toBe(true);
        });
      } finally {
        releaseEdit();
        await Promise.all([edit, publish]);
      }
      await classService.publishClass(rollbackClassId);
      const publishedShifts = await db
        .select()
        .from(shift)
        .where(eq(shift.courseId, rollbackClassId));
      expect(
        publishedShifts.map(({ startAt, endAt }) =>
          endAt.since(startAt).total({ unit: "hours" }),
        ),
      ).toEqual([2, 2]);
      expect(await findShiftCheckJobs()).toHaveLength(0);
    });

    it("rolls back coverage request creation if either notification job fails, and increments version on withdrawal", async () => {
      const { shiftId } = await createPublishedClassWithShift({
        includeSecondScheduleForEligibleVolunteer: true,
      });
      const coverageService = container.resolve("coverageService");

      const emptyEnqueue = vi.spyOn(boss(), "send").mockResolvedValueOnce(null);
      await expect(
        coverageService.createCoverageRequest(volunteer1Id, {
          shiftId,
          category: "emergency",
          details: "Family matter",
        }),
      ).rejects.toThrow(
        "Could not enqueue required job: jobs.process-notification",
      );
      expect(
        await db
          .select()
          .from(coverageRequest)
          .where(eq(coverageRequest.shiftId, shiftId)),
      ).toHaveLength(0);
      emptyEnqueue.mockRestore();

      // Fail on 2nd notification job (coverage.available) after coverage_request + coverage.requested wrote.
      const realSend = boss().send.bind(boss());
      let sendCalls = 0;
      vi.spyOn(boss(), "send").mockImplementation(
        async (...args: Parameters<PgBoss["send"]>) => {
          sendCalls++;
          if (sendCalls === 2) {
            throw new Error("coverage.available enqueue failed");
          }
          return realSend(...args);
        },
      );

      mockSession.setAsVolunteer({
        id: volunteer1Id,
        name: "Vol",
        lastName: "One",
      });

      await expect(
        coverageService.createCoverageRequest(volunteer1Id, {
          shiftId,
          category: "emergency",
          details: "Family matter",
        }),
      ).rejects.toThrow("coverage.available enqueue failed");

      expect(
        await db
          .select()
          .from(coverageRequest)
          .where(eq(coverageRequest.shiftId, shiftId)),
      ).toHaveLength(0);
      expect(await boss().findJobs("jobs.process-notification")).toHaveLength(
        0,
      );

      // Delay notification job execution so withdrawal can advance version before dispatch.
      vi.restoreAllMocks();
      deferNotificationJobs();

      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId,
          category: "emergency",
          details: "Family matter",
        },
      );
      const [created] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, requestId));
      expect(created?.version).toBe(1);

      const [requestedJob] = await findNotificationJobs({
        idempotencyKey: `coverage-requested-${requestId}-v1`,
      });
      const [availableJob] = await findNotificationJobs({
        idempotencyKey: `coverage-available-${requestId}-v1`,
      });
      expect(requestedJob?.state).toBe("created");
      expect(availableJob?.state).toBe("created");

      await coverageService.cancelCoverageRequest(volunteer1Id, requestId);
      const [withdrawn] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, requestId));
      expect(withdrawn?.status).toBe("withdrawn");
      expect(withdrawn?.version).toBe(2);

      // Stale v1 jobs drop without cancelling pgboss rows.
      for (const queued of [requestedJob!, availableJob!]) {
        await processNotificationJob.handler(
          queued.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
      }
      expect(
        await db
          .select()
          .from(notification)
          .where(
            inArray(notification.type, [
              "coverage.requested",
              "coverage.available",
            ]),
          ),
      ).toHaveLength(0);
    });

    it("rolls back coverage fulfillment if notification enqueue fails, serializes concurrent fulfillments, and notifies after unassign + re-fulfill (including same volunteer)", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");

      mockSession.setAsVolunteer({
        id: volunteer1Id,
        name: "Vol",
        lastName: "One",
      });
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId,
          category: "conflict",
          details: "Exam",
        },
      );

      // Wait for coverage-requested job to settle first so our send spy isolates fulfillCoverageRequest.
      await vi.waitFor(
        async () => {
          const notifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "coverage.requested"));
          expect(notifs).toHaveLength(2);
        },
        { timeout: 10_000 },
      );

      // Fail on 2nd notification job (coverage.filled-personal) inside fulfillCoverageRequest.
      const realSend = boss().send.bind(boss());
      let sendCalls = 0;
      vi.spyOn(boss(), "send").mockImplementation(
        async (...args: Parameters<PgBoss["send"]>) => {
          if (args[0] === "jobs.process-notification") {
            sendCalls++;
            if (sendCalls === 2) {
              throw new Error("coverage.filled-personal enqueue failed");
            }
          }
          return realSend(...args);
        },
      );

      mockSession.setAsVolunteer({
        id: volunteer3Id,
        name: "Vol",
        lastName: "Three",
      });
      await expect(
        coverageService.fulfillCoverageRequest(volunteer3Id, requestId),
      ).rejects.toThrow("coverage.filled-personal enqueue failed");

      const [afterFail] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, requestId));
      expect(afterFail?.status).toBe("open");
      expect(afterFail?.coveredByVolunteerUserId).toBeNull();
      expect(afterFail?.version).toBe(1);
      expect(
        await findNotificationJobs({
          type: "coverage.filled",
          coverageRequestId: requestId,
        }),
      ).toHaveLength(0);

      // Concurrent fulfillments serialize via FOR UPDATE so only one volunteer wins.
      vi.restoreAllMocks();
      const [r1, r2] = await Promise.allSettled([
        coverageService.fulfillCoverageRequest(volunteer3Id, requestId),
        coverageService.fulfillCoverageRequest(volunteer4Id, requestId),
      ]);
      expect([r1, r2].filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect([r1, r2].filter((r) => r.status === "rejected")).toHaveLength(1);

      const [resolved] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, requestId));
      expect(resolved?.version).toBe(2);
      const firstWinner = resolved!.coveredByVolunteerUserId!;
      const secondVolunteer =
        firstWinner === volunteer3Id ? volunteer4Id : volunteer3Id;

      await vi.waitFor(
        async () => {
          const personalNotifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "coverage.filled-personal"));
          expect(personalNotifs).toHaveLength(1);
          expect(personalNotifs[0]?.userId).toBe(volunteer1Id);
          expect(personalNotifs[0]?.idempotencyKey).toBe(
            `coverage-filled-personal-${requestId}-v2:${volunteer1Id}`,
          );
        },
        { timeout: 10_000 },
      );

      // Unassign (v3) and re-fulfill by the other volunteer (v4) produces a distinct fulfillment notification.
      await coverageService.unassignCoverage(firstWinner, requestId);
      await coverageService.fulfillCoverageRequest(secondVolunteer, requestId);

      await vi.waitFor(
        async () => {
          const personalNotifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "coverage.filled-personal"));
          expect(personalNotifs).toHaveLength(2);
          expect(personalNotifs.map((n) => n.userId).sort()).toEqual(
            [volunteer1Id, firstWinner].sort(),
          );
          expect(
            personalNotifs.some(
              (n) =>
                n.idempotencyKey ===
                `coverage-filled-personal-${requestId}-v4:${firstWinner}`,
            ),
          ).toBe(true);
        },
        { timeout: 10_000 },
      );

      // Re-fulfilling by the other volunteer (v6) and even by the SAME volunteer after unassign (v8)
      // keeps incrementing version deterministically without key collisions.
      for (const [coverer, substitute, expectedVersion, notificationCount] of [
        [secondVolunteer, firstWinner, 6, 3],
        [firstWinner, firstWinner, 8, 4],
      ] as const) {
        await coverageService.unassignCoverage(coverer, requestId);
        await coverageService.fulfillCoverageRequest(substitute, requestId);
        await vi.waitFor(
          async () => {
            const personalNotifs = await db
              .select()
              .from(notification)
              .where(eq(notification.type, "coverage.filled-personal"));
            expect(personalNotifs).toHaveLength(notificationCount);
            expect(
              await db
                .select()
                .from(notificationEvent)
                .where(
                  eq(
                    notificationEvent.eventKey,
                    `coverage-filled-personal-${requestId}-v${expectedVersion}`,
                  ),
                ),
            ).toHaveLength(1);
          },
          { timeout: 10_000 },
        );
      }
    });

    it("serializes one volunteer fulfilling separate requests for the same shift", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift();
      await assignVolunteer(scheduleId, volunteer2Id);
      const coverageService = container.resolve("coverageService");
      const requestIds = await Promise.all(
        [volunteer1Id, volunteer2Id].map((requester) =>
          coverageService.createCoverageRequest(requester, {
            shiftId,
            category: "conflict",
            details: "Exam",
          }),
        ),
      );

      const results = await Promise.allSettled(
        requestIds.map((id) =>
          coverageService.fulfillCoverageRequest(volunteer3Id, id),
        ),
      );
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(results).toContainEqual({
        status: "rejected",
        reason: expect.objectContaining({
          message: "Cannot cover a shift you are already assigned to.",
        }),
      });
    });

    it("preserves unpublished-term visibility for fulfillment", async () => {
      const { shiftId, termId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        { shiftId, category: "conflict", details: "Exam" },
      );
      await container.resolve("termService").unpublishTerm(termId);
      mockSession.setAsVolunteer({
        id: volunteer3Id,
        name: "Vol",
        lastName: "Three",
      });
      await expect(
        coverageService.fulfillCoverageRequest(volunteer3Id, requestId),
      ).rejects.toThrow("Could not find shift for coverage request");
      expect(
        await findNotificationJobs({
          type: "coverage.filled",
          coverageRequestId: requestId,
        }),
      ).toHaveLength(0);
    });

    it("keeps the requester assigned when an existing resolution has no coverer", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");
      deferNotificationJobs();
      await assignVolunteer(scheduleId, volunteer2Id);
      const input = { shiftId, category: "conflict", details: "Exam" } as const;
      const first = await coverageService.createCoverageRequest(
        volunteer1Id,
        input,
      );
      await coverageService.fulfillCoverageRequest(volunteer3Id, first);
      // The coverer's volunteer FK sets this field to null if their profile is removed.
      await db
        .update(coverageRequest)
        .set({ coveredByVolunteerUserId: null })
        .where(eq(coverageRequest.id, first));
      const second = await coverageService.createCoverageRequest(
        volunteer2Id,
        input,
      );
      await expect(
        coverageService.fulfillCoverageRequest(volunteer1Id, second),
      ).rejects.toThrow("Cannot cover a shift you are already assigned to.");
    });

    it("preserves a fulfillment when reopening would duplicate the covering volunteer's request", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");
      deferNotificationJobs();
      await assignVolunteer(scheduleId, volunteer3Id);
      const input = { shiftId, category: "conflict", details: "Exam" } as const;
      const otherRequestId = await coverageService.createCoverageRequest(
        volunteer3Id,
        input,
      );
      await coverageService.fulfillCoverageRequest(
        volunteer4Id,
        otherRequestId,
      );
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        input,
      );
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);

      await expect(
        coverageService.unassignCoverage(volunteer3Id, requestId),
      ).rejects.toThrow("You already have a coverage request for this shift.");
      const [request] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, requestId));
      expect(request?.coveredByVolunteerUserId).toBe(volunteer3Id);
      expect(request?.status).toBe("resolved");
    });
  });

  describe("rolling horizon sweeper", () => {
    it("schedules jobs.enqueue-shift-notification-checks with cron */5 * * * * at startup", async () => {
      const schedules = await boss().getSchedules();
      expect(
        schedules.find(
          (item) => item.name === "jobs.enqueue-shift-notification-checks",
        ),
      ).toMatchObject({
        name: "jobs.enqueue-shift-notification-checks",
        cron: "*/5 * * * *",
      });
    });

    it("enqueues reminders only for published, non-canceled shifts within the 15-minute rolling horizon", async () => {
      await boss().offWork("jobs.check-shift-notifications");
      const shiftService = container.resolve("shiftService");
      const base = Temporal.Now.instant();
      const makeShift = async (
        startOffset: Temporal.Duration | Temporal.DurationLike,
        { canceled = false, publishTerm = true } = {},
      ) => {
        const startAt = base.add(startOffset);
        const endAt = startAt.add({ hours: 1 });
        // Each same-day occurrence needs its own schedule.
        const { scheduleId } = await createPublishedClassWithShift({
          publishTerm,
        });
        const id = await shiftService.createShift({
          scheduleId,
          date: startAt.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate(),
          startAt,
          endAt,
        });
        if (canceled) {
          await db
            .update(shift)
            .set({ canceled: true })
            .where(eq(shift.id, id));
        }
        return id;
      };

      // Eligible: reminder at +10m (within 15m horizon)
      const horizonShiftId = await makeShift(
        SHIFT_REMINDER_LEAD.add({ minutes: 10 }),
      );
      // Eligible: shift starts in 30m so reminder lead already passed (runs immediately)
      const immediateShiftId = await makeShift({ minutes: 30 });
      // Out of horizon: reminder at +30m
      const farShiftId = await makeShift(
        SHIFT_REMINDER_LEAD.add(SHIFT_CHECK_HORIZON).add({ minutes: 15 }),
      );
      // Already started: -10m
      const startedShiftId = await makeShift({ minutes: -10 });
      // Canceled shift inside horizon
      const canceledShiftId = await makeShift(
        SHIFT_REMINDER_LEAD.add({ minutes: 10 }),
        { canceled: true },
      );
      // Unpublished term shift inside horizon
      const unpublishedShiftId = await makeShift(
        SHIFT_REMINDER_LEAD.add({ minutes: 10 }),
        { publishTerm: false },
      );

      // Run overlapping sweeps twice — deterministic idempotencyKey prevents duplicates.
      const context = { container, cradle: container.cradle };
      await enqueueShiftNotificationChecksJob.handler({}, context);
      await enqueueShiftNotificationChecksJob.handler({}, context);

      const reminderJobs = await findShiftCheckJobs(undefined, "reminder");
      expect(
        reminderJobs.map((j) => (j.data as { shiftId: string }).shiftId).sort(),
      ).toEqual([horizonShiftId, immediateShiftId].sort());

      const horizonJob = reminderJobs.find(
        (j) => (j.data as { shiftId: string }).shiftId === horizonShiftId,
      )!;
      const immediateJob = reminderJobs.find(
        (j) => (j.data as { shiftId: string }).shiftId === immediateShiftId,
      )!;
      expect(
        Temporal.Instant.compare(
          jsDateToInstant(horizonJob.startAfter),
          Temporal.Now.instant(),
        ),
      ).toBeGreaterThan(0);
      expect(
        Temporal.Instant.compare(
          jsDateToInstant(immediateJob.startAfter),
          Temporal.Now.instant(),
        ),
      ).toBeLessThanOrEqual(0);

      for (const excludedId of [
        farShiftId,
        startedShiftId,
        canceledShiftId,
        unpublishedShiftId,
      ]) {
        expect(await findShiftCheckJobs(excludedId, "reminder")).toHaveLength(
          0,
        );
      }

      // Once recorded in notification_event, even removing the pg-boss row won't re-enqueue it.
      await db.insert(notificationEvent).values({
        eventKey: await reminderKey(horizonShiftId),
        type: "shift.reminder",
      });
      await boss().deleteJob("jobs.check-shift-notifications", horizonJob.id);
      await enqueueShiftNotificationChecksJob.handler({}, context);
      expect(await findShiftCheckJobs(horizonShiftId, "reminder")).toHaveLength(
        0,
      );
    });

    it("delivers catch-up reminder when volunteers are assigned after an empty-roster check", async () => {
      await boss().offWork("jobs.check-shift-notifications");
      const { scheduleId } = await createPublishedClassWithShift();
      await db
        .delete(volunteerToSchedule)
        .where(eq(volunteerToSchedule.scheduleId, scheduleId));

      const startAt = Temporal.Now.instant().add({ minutes: 30 });
      const endAt = startAt.add({ hours: 1 });
      const catchupShiftId = await container
        .resolve("shiftService")
        .createShift({
          scheduleId,
          date: startAt.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate(),
          startAt,
          endAt,
        });

      const context = { container, cradle: container.cradle };
      await enqueueShiftNotificationChecksJob.handler({}, context);
      await checkShiftNotificationsJob.handler(
        { shiftId: catchupShiftId, checkType: "reminder" },
        context,
      );
      expect(
        await db
          .select()
          .from(notificationEvent)
          .where(
            eq(notificationEvent.eventKey, await reminderKey(catchupShiftId)),
          ),
      ).toHaveLength(0);

      // Assign volunteer and simulate advancing past the throttle window.
      await assignVolunteer(scheduleId, volunteer1Id);
      await db.execute(
        sql`UPDATE pgboss.job SET singleton_on = singleton_on - interval '1 hour' WHERE name = 'jobs.check-shift-notifications'`,
      );

      await enqueueShiftNotificationChecksJob.handler({}, context);
      expect(await findShiftCheckJobs(catchupShiftId, "reminder")).toHaveLength(
        2,
      );

      await checkShiftNotificationsJob.handler(
        { shiftId: catchupShiftId, checkType: "reminder" },
        context,
      );
      const [reminderJob] = await findNotificationJobs({
        idempotencyKey: await reminderKey(catchupShiftId),
      });
      expect(reminderJob).toBeDefined();

      await processNotificationJob.handler(
        reminderJob!.data as ProcessNotificationPayload,
        context,
      );
      const sent = await db
        .select()
        .from(notification)
        .where(eq(notification.type, "shift.reminder"));
      expect(sent.map((row) => row.userId)).toEqual([volunteer1Id]);
    });

    it("enqueues no-checkin checks within the 15-minute horizon and 2-hour lookback", async () => {
      await boss().offWork("jobs.check-shift-notifications");
      const shiftService = container.resolve("shiftService");
      const base = Temporal.Now.instant();
      const makeEndedShift = async (
        endOffset: Temporal.Duration | Temporal.DurationLike,
        { canceled = false, publishTerm = true } = {},
      ) => {
        const endAt = base.add(endOffset);
        const startAt = endAt.subtract({ hours: 1 });
        // Each same-day occurrence needs its own schedule.
        const { scheduleId } = await createPublishedClassWithShift({
          publishTerm,
        });
        const id = await shiftService.createShift({
          scheduleId,
          date: startAt.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate(),
          startAt,
          endAt,
        });
        if (canceled) {
          await db
            .update(shift)
            .set({ canceled: true })
            .where(eq(shift.id, id));
        }
        return id;
      };

      // Eligible: ends in +10m (within 15m horizon)
      const horizonShiftId = await makeEndedShift({ minutes: 10 });
      // Eligible: ended 30m ago (within 2h lookback)
      const lookbackShiftId = await makeEndedShift({
        minutes: -30,
      });
      // Out of horizon: ends in +30m
      const futureShiftId = await makeEndedShift(
        SHIFT_CHECK_HORIZON.add({ minutes: 15 }),
      );
      // Beyond lookback: ended 3h ago
      const staleShiftId = await makeEndedShift(
        SHIFT_NO_CHECKIN_LOOKBACK.add({ hours: 1 }).negated(),
      );
      // Canceled shift inside horizon
      const canceledShiftId = await makeEndedShift(
        { minutes: 10 },
        { canceled: true },
      );
      // Unpublished term shift inside horizon
      const unpublishedShiftId = await makeEndedShift(
        { minutes: 10 },
        { publishTerm: false },
      );

      const context = { container, cradle: container.cradle };
      await enqueueShiftNotificationChecksJob.handler({}, context);
      await enqueueShiftNotificationChecksJob.handler({}, context);

      const noCheckinJobs = await findShiftCheckJobs(undefined, "no-checkin");
      expect(
        noCheckinJobs
          .map((j) => (j.data as { shiftId: string }).shiftId)
          .sort(),
      ).toEqual([horizonShiftId, lookbackShiftId].sort());

      const horizonJob = noCheckinJobs.find(
        (j) => (j.data as { shiftId: string }).shiftId === horizonShiftId,
      )!;
      const lookbackJob = noCheckinJobs.find(
        (j) => (j.data as { shiftId: string }).shiftId === lookbackShiftId,
      )!;
      expect(
        Temporal.Instant.compare(
          jsDateToInstant(horizonJob.startAfter),
          Temporal.Now.instant(),
        ),
      ).toBeGreaterThan(0);
      expect(
        Temporal.Instant.compare(
          jsDateToInstant(lookbackJob.startAfter),
          Temporal.Now.instant(),
        ),
      ).toBeLessThanOrEqual(0);

      for (const excludedId of [
        futureShiftId,
        staleShiftId,
        canceledShiftId,
        unpublishedShiftId,
      ]) {
        expect(await findShiftCheckJobs(excludedId, "no-checkin")).toHaveLength(
          0,
        );
      }

      await db.insert(notificationEvent).values({
        eventKey: `shift-no-checkin-${lookbackShiftId}`,
        type: "shift.no-checkin",
      });
      await boss().deleteJob("jobs.check-shift-notifications", lookbackJob.id);
      await enqueueShiftNotificationChecksJob.handler({}, context);
      expect(
        await findShiftCheckJobs(lookbackShiftId, "no-checkin"),
      ).toHaveLength(0);
    });
  });

  describe("dispatch boundary", () => {
    it("serializes duplicate event fan-outs via notification_event for both in-app and email-only recipients", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      await container
        .resolve("shiftService")
        .cancelShift({ shiftId, cancelReason: "Weather" });
      const [job] = await findNotificationJobs({
        idempotencyKey: `shift-cancelled-${shiftId}`,
      });
      const payload = job!.data as ProcessNotificationPayload;
      const context = { container, cradle: container.cradle };
      await Promise.all([
        processNotificationJob.handler(payload, context),
        processNotificationJob.handler(payload, context),
      ]);
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.cancelled")),
      ).toHaveLength(3);
      expect(
        await db
          .select()
          .from(notificationEvent)
          .where(eq(notificationEvent.eventKey, payload.idempotencyKey!)),
      ).toHaveLength(1);
      expect(await boss().findJobs("jobs.send-email")).toHaveLength(3);

      // Email-only recipient (in_app: false) is also serialized and deduplicated via notification_event.
      await db.insert(notificationPreference).values({
        userId: volunteer1Id,
        type: "coverage.filled-personal",
        channel: "in_app",
        enabled: false,
      });
      const coverageService = container.resolve("coverageService");
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId: (await createPublishedClassWithShift()).shiftId,
          category: "conflict",
          details: "Exam",
        },
      );
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);
      const [personalJob] = await findNotificationJobs({
        idempotencyKey: `coverage-filled-personal-${requestId}-v2`,
      });
      const personalPayload = personalJob!.data as ProcessNotificationPayload;
      await Promise.all([
        processNotificationJob.handler(personalPayload, context),
        processNotificationJob.handler(personalPayload, context),
      ]);
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "coverage.filled-personal")),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(notificationEvent)
          .where(
            eq(notificationEvent.eventKey, personalPayload.idempotencyKey!),
          ),
      ).toHaveLength(1);
      expect(
        await findEmailJobs({
          type: "coverage.filled-personal",
          coverageRequestId: requestId,
        }),
      ).toHaveLength(1);
    });

    it("suppresses original requester notices after coverage reopens under the coverer", async () => {
      const { shiftId } = await createPublishedClassWithShift({
        includeSecondScheduleForEligibleVolunteer: true,
      });
      deferNotificationJobs({ email: true });
      const coverageService = container.resolve("coverageService");
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId,
          category: "conflict",
          details: "Original reason",
        },
      );
      const [requested] = await findNotificationJobs({
        idempotencyKey: `coverage-requested-${requestId}-v1`,
      });
      const [initialAvailable] = await findNotificationJobs({
        idempotencyKey: `coverage-available-${requestId}-v1`,
      });
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);
      vi.spyOn(boss(), "send").mockRejectedValueOnce(
        new Error("reopen enqueue failed"),
      );
      await expect(
        coverageService.unassignCoverage(volunteer3Id, requestId),
      ).rejects.toThrow("reopen enqueue failed");
      expect(
        (
          await db
            .select()
            .from(coverageRequest)
            .where(eq(coverageRequest.id, requestId))
        )[0]?.status,
      ).toBe("resolved");
      await coverageService.unassignCoverage(volunteer3Id, requestId);

      // v1 jobs remain created in pg-boss and drop silently at dispatch time.
      for (const stale of [requested!, initialAvailable!]) {
        await processNotificationJob.handler(
          stale.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
      }
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "coverage.requested")),
      ).toHaveLength(0);

      const [reopened] = await findNotificationJobs({
        idempotencyKey: `coverage-available-${requestId}-v3`,
      });
      expect(reopened).toBeDefined();
      const payload = reopened!.data as ProcessNotificationPayload;
      expect(payload.actorId).toBe(volunteer3Id);
      expect(payload.context).not.toHaveProperty("reason");
      await processNotificationJob.handler(payload, {
        container,
        cradle: container.cradle,
      });
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "coverage.available")),
      ).toHaveLength(1);
    });

    it("writes times in the zone each volunteer chose", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      await db
        .update(user)
        .set({ timeZone: "America/Toronto" })
        .where(eq(user.id, volunteer1Id));
      const [saved] = await db
        .select({ startAt: shift.startAt })
        .from(shift)
        .where(eq(shift.id, shiftId));
      const context = { container, cradle: container.cradle };
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: await reminderKey(shiftId),
      });
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );

      const toronto = describeShiftStart(saved!.startAt, "America/Toronto");
      const [inApp] = await db
        .select()
        .from(notification)
        .where(
          and(
            eq(notification.type, "shift.reminder"),
            eq(notification.userId, volunteer1Id),
          ),
        );
      expect(inApp?.body).toContain(toronto);

      const email = (
        await findEmailJobs({ type: "shift.reminder", shiftId })
      ).find(
        ({ data }) =>
          (data as SendEmailPayload).notification?.recipientUserId ===
          volunteer1Id,
      );
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails.at(-1)?.text).toContain(toronto);

      // Queued mail follows a zone changed before it goes out.
      await db
        .update(user)
        .set({ timeZone: null })
        .where(eq(user.id, volunteer1Id));
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails.at(-1)?.text).toContain(
        describeShiftStart(saved!.startAt, NEURON_TIMEZONE),
      );
    });

    it("drops reminders when the shift has started before check, fan-out, or email delivery", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      const context = { container, cradle: container.cradle };
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: await reminderKey(shiftId),
      });
      const payload = job!.data as ProcessNotificationPayload;
      await processNotificationJob.handler(payload, context);
      const [email] = await findEmailJobs({
        type: "shift.reminder",
        shiftId,
      });
      const now = Temporal.Now.instant();
      await db
        .update(shift)
        .set({
          startAt: now.subtract({ hours: 2 }),
          endAt: now.subtract({ hours: 1 }),
        })
        .where(eq(shift.id, shiftId));
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails).toHaveLength(0);
      await processNotificationJob.handler(
        { ...payload, idempotencyKey: "overdue-reminder" },
        context,
      );
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.reminder")),
      ).toHaveLength(1);
      expect(
        await findNotificationJobs({ shiftId, type: "shift.reminder" }),
      ).toHaveLength(1);
    });

    it("drops shift checks, fan-outs, and queued emails when a term is unpublished", async () => {
      const { shiftId, termId } = await createPublishedClassWithShift({
        includeSecondScheduleForEligibleVolunteer: true,
      });
      deferNotificationJobs({ email: true });
      const coverageService = container.resolve("coverageService");
      const termService = container.resolve("termService");
      const context = { container, cradle: container.cradle };

      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        { shiftId, category: "conflict", details: "Exam" },
      );

      // Enqueue check notifications and fan-out emails before unpublishing the term.
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      const [reminderJob] = await findNotificationJobs({
        idempotencyKey: await reminderKey(shiftId),
      });
      const [noCheckinJob] = await findNotificationJobs({
        idempotencyKey: `shift-no-checkin-${shiftId}`,
      });
      const [availableJob] = await findNotificationJobs({
        idempotencyKey: `coverage-available-${requestId}-v1`,
      });
      await processNotificationJob.handler(
        reminderJob!.data as ProcessNotificationPayload,
        context,
      );
      await processNotificationJob.handler(
        noCheckinJob!.data as ProcessNotificationPayload,
        context,
      );
      await processNotificationJob.handler(
        availableJob!.data as ProcessNotificationPayload,
        context,
      );
      const [reminderEmail] = await findEmailJobs({
        type: "shift.reminder",
        shiftId,
      });
      const [noCheckinEmail] = await findEmailJobs({
        type: "shift.no-checkin",
        shiftId,
      });
      const [availableEmail] = await findEmailJobs({
        type: "coverage.available",
        coverageRequestId: requestId,
      });

      await termService.unpublishTerm(termId);

      // Queued emails drop once term is unpublished.
      for (const email of [reminderEmail!, noCheckinEmail!, availableEmail!]) {
        await sendEmailJob.handler(email.data as SendEmailPayload, context);
      }
      expect(emailService.sentEmails).toHaveLength(0);

      // Queued fan-outs with fresh idempotencyKeys also drop when term is unpublished.
      for (const [idx, job] of [
        reminderJob!,
        noCheckinJob!,
        availableJob!,
      ].entries()) {
        await processNotificationJob.handler(
          {
            ...(job.data as ProcessNotificationPayload),
            idempotencyKey: `unpub-${idx}-${randomUUID()}`,
          },
          context,
        );
      }
      // Re-running shift checks on an unpublished term produces no new jobs.
      const jobsBefore = (await boss().findJobs("jobs.process-notification"))
        .length;
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      expect(await boss().findJobs("jobs.process-notification")).toHaveLength(
        jobsBefore,
      );

      // Cancelling a shift in an unpublished term suppresses shift.cancelled fan-out.
      await container
        .resolve("shiftService")
        .cancelShift({ shiftId, cancelReason: "Draft change" });
      const [cancelJob] = await findNotificationJobs({
        idempotencyKey: `shift-cancelled-${shiftId}`,
      });
      expect(cancelJob).toBeUndefined();
      // A pre-existing intent must still be suppressed at delivery.
      const visible = await createPublishedClassWithShift();
      await container
        .resolve("shiftService")
        .cancelShift({ shiftId: visible.shiftId, cancelReason: "Weather" });
      const [queued] = await findNotificationJobs({
        shiftId: visible.shiftId,
        type: "shift.cancelled",
      });
      await termService.unpublishTerm(visible.termId);
      await processNotificationJob.handler(
        queued!.data as ProcessNotificationPayload,
        context,
      );
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.cancelled")),
      ).toHaveLength(0);
    });

    it("drops notices about requested and filled coverage when a term is unpublished", async () => {
      const { shiftId, termId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      const { coverageService, termService } = container.cradle;
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        { shiftId, category: "conflict", details: "Exam" },
      );
      await coverageService.fulfillCoverageRequest(volunteer2Id, requestId);
      await termService.unpublishTerm(termId);
      for (const type of [
        "coverage.requested",
        "coverage.filled",
        "coverage.filled-personal",
      ]) {
        const [job] = await findNotificationJobs({ type });
        await processNotificationJob.handler(
          job!.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
      }
      expect(await db.select().from(notification)).toEqual([]);
    });

    it("suppresses queued email delivery and user fan-out when recipient is deactivated", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      const context = { container, cradle: container.cradle };

      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      const [noCheckinJob] = await findNotificationJobs({
        idempotencyKey: `shift-no-checkin-${shiftId}`,
      });
      await processNotificationJob.handler(
        noCheckinJob!.data as ProcessNotificationPayload,
        context,
      );
      const [adminNoCheckinEmail] = await findEmailJobs({
        type: "shift.no-checkin",
        recipientUserId: adminId,
      });

      await container
        .resolve("shiftService")
        .cancelShift({ shiftId, cancelReason: "Weather" });
      const [cancelJob] = await findNotificationJobs({
        idempotencyKey: `shift-cancelled-${shiftId}`,
      });
      await processNotificationJob.handler(
        cancelJob!.data as ProcessNotificationPayload,
        context,
      );
      const [vol1CancelEmail] = await findEmailJobs({
        type: "shift.cancelled",
        recipientUserId: volunteer1Id,
      });
      const [instructorCancelEmail] = await findEmailJobs({
        type: "shift.cancelled",
        recipientUserId: instructorId,
      });

      // Deactivate admin and volunteer1 before email delivery.
      await db
        .update(user)
        .set({ status: "inactive" })
        .where(inArray(user.id, [adminId, volunteer1Id]));

      await sendEmailJob.handler(
        adminNoCheckinEmail!.data as SendEmailPayload,
        context,
      );
      await sendEmailJob.handler(
        vol1CancelEmail!.data as SendEmailPayload,
        context,
      );
      expect(emailService.sentEmails).toHaveLength(0);

      // Active instructor still receives their email.
      await sendEmailJob.handler(
        instructorCancelEmail!.data as SendEmailPayload,
        context,
      );
      expect(emailService.sentEmails).toHaveLength(1);
    });

    it("serializes attendance with an in-flight no-checkin fan-out", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      const context = { container, cradle: container.cradle };
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: `shift-no-checkin-${shiftId}`,
      });
      let releaseDispatch!: () => void;
      const canDispatch = new Promise<void>((resolve) => {
        releaseDispatch = resolve;
      });
      let notifyLocked!: () => void;
      const locked = new Promise<void>((resolve) => {
        notifyLocked = resolve;
      });
      const preferenceService = container.resolve("preferenceService");
      const preferences =
        preferenceService.getPreferencesForRecipients.bind(preferenceService);
      vi.spyOn(
        preferenceService,
        "getPreferencesForRecipients",
      ).mockImplementationOnce(async (params) => {
        notifyLocked();
        await canDispatch;
        return preferences(params);
      });
      const dispatch = processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );
      await locked;
      const checkIn = container
        .resolve("shiftService")
        .checkIn(shiftId, volunteer1Id);
      try {
        await vi.waitFor(async () => {
          const [result] = await db.execute<{ blocked: boolean }>(
            sql`select exists (
              select 1 from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'
              and query like '%for no key update%'
            ) as blocked`,
          );
          expect(result?.blocked).toBe(true);
        });
        expect(
          await db
            .select()
            .from(shiftAttendance)
            .where(eq(shiftAttendance.shiftId, shiftId)),
        ).toHaveLength(0);
      } finally {
        releaseDispatch();
        await Promise.all([dispatch, checkIn]);
      }
      expect(
        await db
          .select()
          .from(shiftAttendance)
          .where(eq(shiftAttendance.shiftId, shiftId)),
      ).toHaveLength(1);
    });

    it("refreshes a no-checkin email when one volunteer checks in and another is still missing", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift();
      await assignVolunteer(scheduleId, volunteer2Id);
      const context = { container, cradle: container.cradle };
      deferNotificationJobs({ email: true });
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: `shift-no-checkin-${shiftId}`,
      });
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );
      const [email] = await findEmailJobs({
        type: "shift.no-checkin",
        shiftId,
      });
      await container.resolve("shiftService").checkIn(shiftId, volunteer1Id);
      await sendEmailJob.handler(email!.data as SendEmailPayload, context);
      expect(emailService.sentEmails).toHaveLength(1);
      expect(emailService.sentEmails[0]?.text).toContain("Vol Two");
      expect(emailService.sentEmails[0]?.text).not.toContain("Vol One");
    });

    it("drops queued no-checkin alerts if attendance has since been recorded", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const context = { container, cradle: container.cradle };
      deferNotificationJobs({ email: true });
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        context,
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: `shift-no-checkin-${shiftId}`,
      });
      expect(job?.state).toBe("created");
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        context,
      );
      const [emailJob] = await findEmailJobs({
        type: "shift.no-checkin",
        shiftId,
      });
      expect(emailJob?.state).toBe("created");
      await db.insert(shiftAttendance).values({
        shiftId,
        userId: volunteer1Id,
        status: "present",
        checkedInAt: Temporal.Now.instant(),
      });
      await sendEmailJob.handler(emailJob!.data as SendEmailPayload, context);
      expect(emailService.sentEmails).toHaveLength(0);

      // Replay the delayed payload with a clean idempotency key to exercise fan-out.
      const delayedPayload = job!.data as ProcessNotificationPayload;
      await processNotificationJob.handler(
        { ...delayedPayload, idempotencyKey: "late-check-in" },
        context,
      );
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.no-checkin")),
      ).toHaveLength(1);
      expect(
        await findEmailJobs({ type: "shift.no-checkin", shiftId }),
      ).toHaveLength(1);
    });

    it("resolves queued reminders against current coverage and suppresses email after shift cancellation", async () => {
      const { shiftId, scheduleId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");
      const shiftService = container.resolve("shiftService");
      const context = { container, cradle: container.cradle };
      deferNotificationJobs({ email: true });
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId,
          category: "conflict",
          details: "Exam",
        },
      );
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        context,
      );
      const [reminder] = await findNotificationJobs({
        idempotencyKey: await reminderKey(shiftId),
      });
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);
      await processNotificationJob.handler(
        reminder!.data as ProcessNotificationPayload,
        context,
      );
      const reminders = await db
        .select()
        .from(notification)
        .where(eq(notification.type, "shift.reminder"));
      expect(reminders.map((row) => row.userId)).toEqual([volunteer3Id]);
      await assignVolunteer(scheduleId, volunteer2Id);
      const openRequestId = await coverageService.createCoverageRequest(
        volunteer2Id,
        {
          shiftId,
          category: "conflict",
          details: "Exam",
        },
      );
      const [reminderEmail] = await findEmailJobs({
        type: "shift.reminder",
        shiftId,
      });
      expect(reminderEmail?.state).toBe("created");
      await shiftService.cancelShift({ shiftId, cancelReason: "Weather" });

      // Queued reminder email and coverage jobs drop cleanly after shift cancellation.
      await sendEmailJob.handler(
        reminderEmail!.data as SendEmailPayload,
        context,
      );
      for (const key of [
        `coverage-requested-${openRequestId}-v1`,
        `coverage-filled-personal-${requestId}-v2`,
      ]) {
        const [queued] = await findNotificationJobs({ idempotencyKey: key });
        expect(queued?.state).toBe("created");
        await processNotificationJob.handler(
          queued!.data as ProcessNotificationPayload,
          context,
        );
      }
      expect(emailService.sentEmails).toHaveLength(0);

      await expect(
        coverageService.unassignCoverage(volunteer3Id, requestId),
      ).rejects.toThrow(
        "Cannot reopen a coverage request for a canceled shift",
      );
      const [cancellation] = await findNotificationJobs({
        idempotencyKey: `shift-cancelled-${shiftId}`,
      });
      await processNotificationJob.handler(
        cancellation!.data as ProcessNotificationPayload,
        context,
      );
      const canceled = await db
        .select()
        .from(notification)
        .where(eq(notification.type, "shift.cancelled"));
      expect(canceled.map((row) => row.userId).sort()).toEqual(
        [
          adminId,
          instructorId,
          volunteer1Id,
          volunteer2Id,
          volunteer3Id,
        ].sort(),
      );
      mockSession.setAsVolunteer({
        id: volunteer4Id,
        name: "Vol",
        lastName: "Four",
      });
      expect(
        (await coverageService.listCoverageRequests({ status: "open" })).data,
      ).toHaveLength(0);
      await expect(
        coverageService.cancelCoverageRequest(volunteer2Id, openRequestId),
      ).rejects.toThrow("Cannot withdraw a request for a cancelled shift.");
      const [closed] = await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.id, openRequestId));
      expect(closed).toMatchObject({ status: "cancelled", version: 2 });
      expect(
        await db.query.coverageRequest.findFirst({
          where: eq(coverageRequest.id, requestId),
        }),
      ).toMatchObject({
        status: "cancelled",
        version: 3,
        coveredByVolunteerUserId: volunteer3Id,
      });
      const emails = await findEmailJobs({ shiftId, type: "shift.cancelled" });
      expect(emails).toHaveLength(5);
      for (const job of emails)
        await sendEmailJob.handler(job.data as SendEmailPayload, context);
      expect(emailService.sentEmails.map((e) => e.to)).toEqual(
        expect.arrayContaining([
          `vol1-${volunteer1Id}@test.com`,
          `vol2-${volunteer2Id}@test.com`,
          `vol3-${volunteer3Id}@test.com`,
        ]),
      );
      for (const email of emailService.sentEmails) {
        expect(email.text).toContain("coverage");
        expect(email.text).not.toContain("Exam");
      }
    });

    it("drops a reminder if cancellation commits before fan-out", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const shiftService = container.resolve("shiftService");
      deferNotificationJobs();
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "reminder" },
        { container, cradle: container.cradle },
      );
      const [job] = await findNotificationJobs({
        idempotencyKey: await reminderKey(shiftId),
      });
      expect(job?.state).toBe("created");

      await shiftService.cancelShift({ shiftId, cancelReason: "Weather" });
      await processNotificationJob.handler(
        job!.data as ProcessNotificationPayload,
        { container, cradle: container.cradle },
      );
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.reminder")),
      ).toHaveLength(0);
    });

    it("drops pending fulfillment notifications when a request reopens", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const coverageService = container.resolve("coverageService");
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId,
          category: "conflict",
          details: "Exam",
        },
      );
      deferNotificationJobs({ email: true });
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);

      // Snapshot jobs for v2 before reopening to v3.
      const [filledJob] = await findNotificationJobs({
        idempotencyKey: `coverage-filled-${requestId}-v2`,
      });
      const [personalJob] = await findNotificationJobs({
        idempotencyKey: `coverage-filled-personal-${requestId}-v2`,
      });
      await coverageService.unassignCoverage(volunteer3Id, requestId);

      for (const job of [filledJob!, personalJob!]) {
        expect(job.state).toBe("created");
        await processNotificationJob.handler(
          job.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
      }
      expect(
        await db
          .select()
          .from(notification)
          .where(
            inArray(notification.type, [
              "coverage.filled",
              "coverage.filled-personal",
            ]),
          ),
      ).toHaveLength(0);
      expect(emailService.sentEmails).toHaveLength(0);
    });

    it("recovers from mid-fanout dispatch failure and SMTP failure with idempotent retries", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const shiftService = container.resolve("shiftService");

      // Inject failure during jobs.process-notification fan-out (2nd email enqueue fails),
      // so NotificationService rolls back its in-app notification inserts and fails the attempt.
      const realSend = boss().send.bind(boss());
      let emailEnqueues = 0;
      let injectedFanoutFailure = false;
      vi.spyOn(boss(), "send").mockImplementation(
        async (...args: Parameters<PgBoss["send"]>) => {
          if (args[0] === "jobs.send-email") {
            emailEnqueues++;
            if (!injectedFanoutFailure && emailEnqueues === 2) {
              injectedFanoutFailure = true;
              throw new Error("transient email enqueue failure");
            }
          }
          return realSend(...args);
        },
      );

      // Also fail SMTP once on the first email attempt to exercise external transport retry.
      const realEmailSend = emailService.send.bind(emailService);
      let injectedSmtpFailure = false;
      vi.spyOn(emailService, "send").mockImplementation(async (...args) => {
        if (!injectedSmtpFailure) {
          injectedSmtpFailure = true;
          throw new Error("transient SMTP outage");
        }
        return realEmailSend(...args);
      });

      const errorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      await shiftService.cancelShift({ shiftId, cancelReason: "Weather" });

      // Wait for the initial notification job attempt to fail into "retry" state.
      await vi.waitFor(
        async () => {
          expect(injectedFanoutFailure).toBe(true);
          const jobs = await findNotificationJobs({
            idempotencyKey: `shift-cancelled-${shiftId}`,
          });
          expect(jobs[0]?.state).toBe("retry");
        },
        { timeout: 10_000 },
      );

      // Because fan-out rolled back atomically, zero notifications or notification_event rows exist.
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.cancelled")),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(notificationEvent)
          .where(eq(notificationEvent.eventKey, `shift-cancelled-${shiftId}`)),
      ).toHaveLength(0);

      // Expedite retry delay so pg-boss re-dispatches the notification job immediately.
      await db.execute(
        sql`UPDATE pgboss.job SET start_after = now() WHERE name = 'jobs.process-notification' AND state = 'retry'`,
      );

      // Wait for fan-out to commit all 3 in-app notifications and trigger the injected SMTP retry.
      await vi.waitFor(
        async () => {
          const notifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "shift.cancelled"));
          expect(notifs).toHaveLength(3);
          expect(injectedSmtpFailure).toBe(true);
          const retryingEmails = await db.execute(
            sql`SELECT count(*)::int AS cnt FROM pgboss.job WHERE name = 'jobs.send-email' AND state = 'retry'`,
          );
          expect(
            (retryingEmails[0] as { cnt?: number } | undefined)?.cnt,
          ).toBeGreaterThanOrEqual(1);
        },
        { timeout: 10_000 },
      );

      // Expedite SMTP retry delay -> all 3 emails succeed without duplicating in-app notifications.
      await db.execute(
        sql`UPDATE pgboss.job SET start_after = now() WHERE name = 'jobs.send-email' AND state = 'retry'`,
      );

      await vi.waitFor(
        async () => {
          expect(emailService.sentEmails).toHaveLength(3);
        },
        { timeout: 10_000 },
      );

      errorSpy.mockRestore();

      // Re-running processNotification directly is strictly idempotent (no duplicate notifications or email jobs).
      const payload = (
        await findNotificationJobs({
          idempotencyKey: `shift-cancelled-${shiftId}`,
        })
      )[0]!.data as ProcessNotificationPayload;
      await processNotificationJob.handler(payload, {
        container,
        cradle: container.cradle,
      });

      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.cancelled")),
      ).toHaveLength(3);
      expect(await boss().findJobs("jobs.send-email")).toHaveLength(3);
    });

    it("retries shift checks without duplicating notifications and skips no-checkin alerts after attendance", async () => {
      const { shiftId } = await createPublishedClassWithShift();
      const { shiftId: checkedInShiftId } = await createPublishedClassWithShift(
        { dates: [`${fixtureYear}-07-20`] },
      );

      const cradle = container.cradle;
      const reminderPayload = { shiftId, checkType: "reminder" } as const;

      // Mark volunteer1 checked in on the second shift so no-checkin stays silent for it.
      await db.insert(shiftAttendance).values({
        shiftId: checkedInShiftId,
        userId: volunteer1Id,
        status: "present",
        checkedInAt: Temporal.Now.instant(),
      });

      // Inject failure on first reminder check attempt, then verify retry succeeds idempotently.
      vi.spyOn(boss(), "send").mockRejectedValueOnce(
        new Error("transient reminder enqueue failure"),
      );
      await expect(
        checkShiftNotificationsJob.handler(reminderPayload, {
          container,
          cradle,
        }),
      ).rejects.toThrow("transient reminder enqueue failure");

      await checkShiftNotificationsJob.handler(reminderPayload, {
        container,
        cradle,
      });
      await checkShiftNotificationsJob.handler(
        { shiftId, checkType: "no-checkin" },
        { container, cradle },
      );
      await checkShiftNotificationsJob.handler(
        { shiftId: checkedInShiftId, checkType: "no-checkin" },
        { container, cradle },
      );

      await vi.waitFor(
        async () => {
          const reminderNotifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "shift.reminder"));
          const noCheckinNotifs = await db
            .select()
            .from(notification)
            .where(eq(notification.type, "shift.no-checkin"));
          expect(reminderNotifs).toHaveLength(1);
          expect(reminderNotifs[0]?.userId).toBe(volunteer1Id);
          expect(noCheckinNotifs).toHaveLength(1);
          expect(noCheckinNotifs[0]?.sourceId).toBe(shiftId);
          expect(emailService.sentEmails).toHaveLength(2);
        },
        { timeout: 10_000 },
      );

      // Checked-in shift must never produce a no-checkin alert.
      const checkedInAlerts = await db
        .select()
        .from(notification)
        .where(
          and(
            eq(notification.type, "shift.no-checkin"),
            eq(notification.sourceId, checkedInShiftId),
          ),
        );
      expect(checkedInAlerts).toHaveLength(0);
      await checkShiftNotificationsJob.handler(reminderPayload, {
        container,
        cradle,
      });
      expect(
        await findNotificationJobs({
          idempotencyKey: await reminderKey(shiftId),
        }),
      ).toHaveLength(1);
    });
  });

  // Exercise the database cascades directly. Application deletion now
  // protects published history, but queued jobs still have to tolerate
  // records removed by maintenance outside the application.
  describe("parent deletion", () => {
    it("serializes deletion with an active cancellation-notice fan-out", async () => {
      const { classId, shiftId } = await createPublishedClassWithShift();
      deferNotificationJobs({ email: true });
      await container
        .resolve("shiftService")
        .cancelShift({ shiftId, cancelReason: "Weather" });
      const [job] = await findNotificationJobs({
        idempotencyKey: `shift-cancelled-${shiftId}`,
      });
      let notifyLocked!: () => void;
      const locked = new Promise<void>((resolve) => {
        notifyLocked = resolve;
      });
      let releaseDispatch!: () => void;
      const canDispatch = new Promise<void>((resolve) => {
        releaseDispatch = resolve;
      });
      const preferenceService = container.resolve("preferenceService");
      const getPrefs =
        preferenceService.getPreferencesForRecipients.bind(preferenceService);
      vi.spyOn(
        preferenceService,
        "getPreferencesForRecipients",
      ).mockImplementationOnce(async (params) => {
        notifyLocked();
        await canDispatch;
        return getPrefs(params);
      });
      const context = { container, cradle: container.cradle };
      const payload = job!.data as ProcessNotificationPayload;
      const dispatch = processNotificationJob.handler(payload, context);
      await locked;
      const deletion = db
        .delete(course)
        .where(eq(course.id, classId))
        .execute();
      try {
        await vi.waitFor(async () => {
          const [row] = await db.execute<{ blocked: boolean }>(
            sql`select exists (select 1 from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'
              and query like '%delete from "course"%') as blocked`,
          );
          expect(row?.blocked).toBe(true);
        });
      } finally {
        releaseDispatch();
        await Promise.all([dispatch, deletion]);
      }
      const emails = await findEmailJobs({
        type: "shift.cancelled",
        shiftId,
      });
      expect(emails).toHaveLength(3);
      for (const email of emails) {
        await sendEmailJob.handler(email.data as SendEmailPayload, context);
      }
      const before = await db.select().from(notification);
      await processNotificationJob.handler(
        { ...payload, idempotencyKey: "deleted-shift" },
        context,
      );
      expect(await db.select().from(notification)).toHaveLength(before.length);
      expect(emailService.sentEmails).toHaveLength(0);
    });

    it.each(["shift", "class", "term"] as const)(
      "drops queued notifications when deleting a %s",
      async (parent) => {
        const { classId, termId, shiftId } =
          await createPublishedClassWithShift();
        deferNotificationJobs({ email: true });
        await container
          .resolve("shiftService")
          .cancelShift({ shiftId, cancelReason: "Weather" });
        const [cancelJob] = await findNotificationJobs({
          idempotencyKey: `shift-cancelled-${shiftId}`,
        });
        await processNotificationJob.handler(
          cancelJob!.data as ProcessNotificationPayload,
          { container, cradle: container.cradle },
        );
        const emails = await findEmailJobs({
          type: "shift.cancelled",
          shiftId,
        });
        expect(emails).toHaveLength(3);

        switch (parent) {
          case "shift":
            await db.delete(shift).where(eq(shift.id, shiftId));
            break;
          case "class":
            await db.delete(course).where(eq(course.id, classId)).execute();
            break;
          case "term":
            await db.delete(term).where(eq(term.id, termId));
            break;
        }
        expect(
          await db.select().from(shift).where(eq(shift.id, shiftId)),
        ).toHaveLength(0);

        // Queued fan-out and email jobs drop silently because parent shift is deleted.
        for (const email of emails) {
          await sendEmailJob.handler(email.data as SendEmailPayload, {
            container,
            cradle: container.cradle,
          });
        }
        const beforeNotifCount = (await db.select().from(notification)).length;
        await processNotificationJob.handler(
          {
            ...(cancelJob!.data as ProcessNotificationPayload),
            idempotencyKey: `after-delete-${parent}-${shiftId}`,
          },
          { container, cradle: container.cradle },
        );
        expect(await db.select().from(notification)).toHaveLength(
          beforeNotifCount,
        );
        expect(emailService.sentEmails).toHaveLength(0);
      },
    );
  });

  describe("restart boundary", () => {
    it("recovers committed shift creation, coverage request, coverage fulfillment, cancellation events, and rolling-horizon checks after worker restart", async () => {
      // Delay notification dispatch so jobs remain pending across the simulated crash/restart.
      deferNotificationJobs();

      const {
        shiftId: activeShiftId,
        scheduleId,
        shifts,
      } = await createPublishedClassWithShift({
        includeSecondScheduleForEligibleVolunteer: true,
      });
      const { shiftId: canceledShiftId } = await createPublishedClassWithShift({
        dates: [`${fixtureYear}-07-22`],
      });

      // Create a shift whose reminder falls inside the 15-minute rolling horizon (+70m startAt -> +10m reminderAt).
      const shiftService = container.resolve("shiftService");
      const nearStart = Temporal.Now.instant()
        .add(SHIFT_REMINDER_LEAD)
        .add({ minutes: 10 });
      const nearEnd = nearStart.add({ hours: 1 });
      const nearShiftId = await shiftService.createShift({
        scheduleId,
        date: nearStart.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate(),
        startAt: nearStart,
        endAt: nearEnd,
      });
      await enqueueShiftNotificationChecksJob.handler(
        {},
        { container, cradle: container.cradle },
      );

      const coverageService = container.resolve("coverageService");

      mockSession.setAsVolunteer({
        id: volunteer1Id,
        name: "Vol",
        lastName: "One",
      });
      const requestId = await coverageService.createCoverageRequest(
        volunteer1Id,
        {
          shiftId: activeShiftId,
          category: "health",
          details: "Doctor appointment",
        },
      );
      const openRequestId = await coverageService.createCoverageRequest(
        volunteer2Id,
        {
          shiftId: shifts[1]!.id,
          category: "conflict",
          details: "Exam",
        },
      );

      mockSession.setAsVolunteer({
        id: volunteer3Id,
        name: "Vol",
        lastName: "Three",
      });
      await coverageService.fulfillCoverageRequest(volunteer3Id, requestId);

      mockSession.setAsAdmin({ id: adminId, name: "Admin", lastName: "User" });
      await shiftService.cancelShift({
        shiftId: canceledShiftId,
        cancelReason: "Room unavailable",
      });

      // Simulate process shutdown/crash BEFORE any queued domain events were dispatched.
      vi.restoreAllMocks();
      await jobService.stop();
      await container.dispose();

      // Confirm zero notifications were created before restart.
      expect(await db.select().from(notification)).toHaveLength(0);

      // Make committed notification jobs and nearShiftId's reminder due on startup.
      await db.execute(
        sql`UPDATE pgboss.job SET start_after = now()
            WHERE name IN ('jobs.process-notification', 'jobs.check-shift-notifications')`,
      );

      // Start a brand-new container and JobService simulating application restart.
      const restarted = createRealEventContainer(db);
      jobService = restarted.jobService;
      container = restarted.container;
      await restarted.jobService.start();

      await vi.waitFor(
        async () => {
          const allNotifs = await db.select().from(notification);
          const byType = (type: string) =>
            allNotifs.filter((n) => n.type === type);

          expect(byType("coverage.requested")).toHaveLength(4);
          expect(byType("coverage.available")).toHaveLength(1);
          expect(byType("coverage.available")[0]?.sourceId).toBe(openRequestId);
          expect(byType("coverage.filled")).toHaveLength(2); // admin + instructor
          expect(byType("coverage.filled-personal")).toHaveLength(1); // volunteer1
          expect(byType("shift.cancelled")).toHaveLength(3); // admin + instructor + volunteer1
          expect(byType("shift.reminder")).toHaveLength(1);
          expect(byType("shift.reminder")[0]?.sourceId).toBe(nearShiftId);
          expect(byType("shift.reminder")[0]?.userId).toBe(volunteer1Id);
          expect(restarted.emailService.sentEmails).toHaveLength(12);
        },
        { timeout: 30_000 },
      );
    }, 40_000);

    it("recovers pending email jobs after mid-pipeline SMTP failure and restart without duplicating in-app notifications", async () => {
      const { shiftId } = await createPublishedClassWithShift();

      // Fail all SMTP sends before restart while allowing notification fan-out to commit.
      vi.spyOn(emailService, "send").mockRejectedValue(
        new Error("SMTP unreachable"),
      );
      const errorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      await container.resolve("shiftService").cancelShift({
        shiftId,
        cancelReason: "Power outage",
      });

      await vi.waitFor(
        async () => {
          expect(
            await db
              .select()
              .from(notification)
              .where(eq(notification.type, "shift.cancelled")),
          ).toHaveLength(3);
          const retrying = await db.execute(
            sql`SELECT count(*)::int AS cnt FROM pgboss.job WHERE name = 'jobs.send-email' AND state = 'retry'`,
          );
          expect((retrying[0] as { cnt?: number } | undefined)?.cnt).toBe(3);
        },
        { timeout: 10_000 },
      );
      errorSpy.mockRestore();

      // Simulate restart with a fresh container and healthy SMTP.
      vi.restoreAllMocks();
      await jobService.stop();
      await container.dispose();

      await db.execute(
        sql`UPDATE pgboss.job SET start_after = now() WHERE name = 'jobs.send-email' AND state = 'retry'`,
      );

      const restarted = createRealEventContainer(db);
      jobService = restarted.jobService;
      container = restarted.container;
      await restarted.jobService.start();

      await vi.waitFor(
        async () => {
          expect(restarted.emailService.sentEmails).toHaveLength(3);
        },
        { timeout: 10_000 },
      );
      // In-app notifications were not duplicated across restart recovery.
      expect(
        await db
          .select()
          .from(notification)
          .where(eq(notification.type, "shift.cancelled")),
      ).toHaveLength(3);
    });
  });
});
