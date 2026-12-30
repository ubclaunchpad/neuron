import { asValue } from "awilix";
import { randomUUID } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateClass, type UpdateClassInput } from "@/models/api/class";
import { env } from "@/env";
import {
  course,
  shift,
  term,
  user,
  volunteer,
  volunteerToSchedule,
} from "@/server/db/schema";
import {
  NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
  notifyScheduleAssignmentJob as job,
  type ScheduleAssignmentChange,
} from "@/server/jobs/definitions/notify-schedule-assignment.job";
import { JobService, type IJobService } from "@/server/services/jobService";
import type { IClassService } from "@/server/services/entity/classService";
import type { IShiftService } from "@/server/services/entity/shiftService";
import type { ITermService } from "@/server/services/entity/termService";
import type { MockEmailService } from "../mocks/mock-email-service";
import type { MockJobService } from "../mocks/mock-job-service";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

describe("schedule assignment notification job", () => {
  let scope: ITestServiceScope;
  let classes: IClassService;
  let terms: ITermService;
  let mail: MockEmailService;
  let jobs: MockJobService;
  let volunteerId: string;
  let termId: string;
  let classId: string;
  let scheduleId: string;
  const year = Temporal.Now.plainDateISO("UTC").add({ years: 1 }).year;

  beforeEach(async () => {
    scope = createTestScope();
    scope.mockSession.setAsAdmin();
    classes = scope.resolve<IClassService>("classService");
    terms = scope.resolve<ITermService>("termService");
    mail = scope.resolve<MockEmailService>("emailService");
    jobs = scope.resolve<MockJobService>("jobService");
    volunteerId = randomUUID();
    await scope.db.insert(user).values({
      id: volunteerId,
      name: "Target",
      lastName: "Volunteer",
      email: `${volunteerId}@test.com`,
      role: "volunteer",
      status: "active",
      emailVerified: true,
    });
    await scope.db.insert(volunteer).values({ userId: volunteerId });
    termId = await terms.createTerm({
      name: `Assignment ${randomUUID()}`,
      startDate: `${year}-06-01`,
      endDate: `${year}-08-31`,
      holidays: [],
    });
    classId = await classes.createClass({
      termId,
      name: "Assignment class",
      category: "literacy",
      schedules: [
        {
          type: "single" as const,
          extraDates: [`${year}-07-15`, `${year}-07-22`],
        },
        { type: "weekly" as const, weekday: "MO" as const, interval: 1 },
        { type: "weekly" as const, weekday: "TU" as const, interval: 2 },
        { type: "monthly" as const, weekday: "WE" as const, nth: 2 },
      ].map((rule) => ({
        localStartTime: Temporal.PlainTime.from("10:00"),
        localEndTime: Temporal.PlainTime.from("11:00"),
        volunteerUserIds: [],
        instructorUserIds: [],
        preferredVolunteerCount: 2,
        rule,
      })),
    });
    scheduleId = (await classes.getClass(classId)).schedules.find(
      (s) => s.rule.type === "single",
    )!.id;
    await classes.publishClass(classId);
    await terms.publishTerm(termId);
    jobs.calls.length = 0;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await scope.db.delete(course).where(eq(course.id, classId));
    await scope.db.delete(term).where(eq(term.id, termId));
    await scope.db.delete(user).where(eq(user.id, volunteerId));
    scope.dispose();
  });

  const updateInput = (added: string[], removed: string[]) => ({
    id: classId,
    addedSchedules: [],
    deletedSchedules: [],
    updatedSchedules: [
      {
        id: scheduleId,
        addedVolunteerUserIds: added,
        removedVolunteerUserIds: removed,
        addedInstructorUserIds: [],
        removedInstructorUserIds: [],
      },
    ],
  });
  const update = (added: string[], removed: string[]) =>
    classes.updateClass(updateInput(added, removed));
  const queued = () =>
    jobs.calls.filter(
      (call) => call.jobName === NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
    );
  const latest = () => queued().at(-1)!.data as ScheduleAssignmentChange;
  const execute = (payload = latest()) =>
    job.handler(payload, {
      container: scope.container,
      cradle: scope.container.cradle,
    });

  it("enqueues with the application transaction", async () => {
    await update([volunteerId], []);
    expect(queued()).toHaveLength(1);
    expect(queued()[0]?.data).toMatchObject({
      scheduleId,
      volunteerUserId: volunteerId,
      change: "added",
    });
    expect(queued()[0]?.options).toMatchObject({
      transaction: expect.any(Object),
    });
    await execute();
    expect(mail.sentEmails).toHaveLength(1);
    expect(mail.sentEmails[0]).toMatchObject({
      to: `${volunteerId}@test.com`,
      subject: "New schedule assignment: Assignment class",
      text: expect.stringContaining("Jul 15"),
      html: expect.stringContaining('href="http://localhost:3000/schedule"'),
    });
    expect(queued()).toHaveLength(1); // No second rendered-email queue.
  });

  async function save(patch: Partial<UpdateClassInput>) {
    const { revision } = await classes.getClass(classId);
    const request = UpdateClass.parse({ id: classId, revision, ...patch });
    await classes.updateClass({
      ...request,
      reviewed: await classes.previewClass(request),
    });
  }

  it("describes the shifts as they are at delivery, with a line for each time", async () => {
    scope.mockSession.setAsAdmin({ id: volunteerId });
    await update([volunteerId], []);
    const added = latest();
    await save({
      updatedSchedules: [
        { id: scheduleId, localStartTime: "09:00", timeAfter: `${year}-07-15` },
      ],
    });
    const changed = latest();
    expect(changed).toMatchObject({
      volunteerUserId: volunteerId,
      change: "changed",
      changedFrom: `${year}-07-22`,
    });
    await execute(added);
    await execute(changed);
    expect(mail.sentEmails).toHaveLength(2);
    expect(mail.sentEmails[0]?.text).toContain("On Jul 15, 10–11AM");
    expect(mail.sentEmails[0]?.text).toContain("On Jul 22, 9–11AM");
    // A change only covers the days it applies to.
    expect(mail.sentEmails[1]?.text).toContain("On Jul 22, 9–11AM");
    expect(mail.sentEmails[1]?.text).not.toContain("Jul 15");
    expect(mail.sentEmails[1]?.text).toContain(`July 22, ${year}`);
    expect(mail.sentEmails[1]?.subject).toBe(
      "Schedule changed: Assignment class",
    );
  });

  it("starts a change from the first shift still on when it's sent", async () => {
    scope.mockSession.setAsAdmin({ id: volunteerId });
    await update([volunteerId], []);
    await save({
      updatedSchedules: [{ id: scheduleId, localStartTime: "09:00" }],
    });
    const changed = latest();
    expect(changed.changedFrom).toBe(`${year}-07-15`);
    const first = await scope.db.query.shift.findFirst({
      where: and(
        eq(shift.scheduleId, scheduleId),
        eq(shift.date, `${year}-07-15`),
      ),
    });
    await scope
      .resolve<IShiftService>("shiftService")
      .cancelShift({ shiftId: first!.id, cancelReason: "" });
    await execute(changed);
    const { text } = mail.sentEmails.at(-1)!;
    expect(text).toContain(`July 22, ${year}`);
    expect(text).not.toMatch(/Jul(y)? 15/);
  });

  it("splits a time that comes back after another one", async () => {
    scope.mockSession.setAsAdmin({ id: volunteerId });
    const { id } = (await classes.getClass(classId)).schedules.find(
      (s) => s.rule.type === "weekly" && s.rule.weekday === "MO",
    )!;
    const change = (patch: object) =>
      save({ updatedSchedules: [{ id, ...patch }] });
    await change({ localStartTime: "09:00", timeAfter: `${year}-06-30` });
    await change({ localStartTime: "10:00", timeAfter: `${year}-07-31` });
    await change({ addedVolunteerUserIds: [volunteerId] });
    await execute();
    const { text } = mail.sentEmails[0]!;
    expect(text.match(/Weekly on Mondays, [^ ]+/g)).toEqual([
      "Weekly on Mondays, 10–11AM",
      "Weekly on Mondays, 9–11AM",
      "Weekly on Mondays, 10–11AM",
    ]);
  });

  it("emails an instructor added with a new time about every shift", async () => {
    const instructorId = randomUUID();
    await scope.db.insert(user).values({
      id: instructorId,
      name: "New",
      lastName: "Instructor",
      email: `${instructorId}@test.com`,
      role: "instructor",
      status: "active",
      emailVerified: true,
    });
    await save({
      updatedSchedules: [
        {
          id: scheduleId,
          localStartTime: "09:00",
          timeAfter: `${year}-07-15`,
          addedInstructorUserIds: [instructorId],
        },
      ],
    });
    expect(queued()).toHaveLength(1);
    await execute();
    expect(mail.sentEmails[0]?.to).toBe(`${instructorId}@test.com`);
    expect(mail.sentEmails[0]?.text).toContain("On Jul 15, 10–11AM");
    expect(mail.sentEmails[0]?.text).toContain("On Jul 22, 9–11AM");
    await scope.db.delete(user).where(eq(user.id, instructorId));
  });

  it("gives someone added with a new time one email, in place of a change", async () => {
    await save({
      updatedSchedules: [
        {
          id: scheduleId,
          localStartTime: "09:00",
          addedVolunteerUserIds: [volunteerId],
        },
      ],
    });
    expect(queued()).toHaveLength(1);
    await execute();
    expect(mail.sentEmails[0]).toMatchObject({
      subject: "New schedule assignment: Assignment class",
      text: expect.stringMatching(/On Jul 15, 22, 9–11AM/),
    });
  });

  it.each(["move again", "end", "unassign"])(
    "keeps a queued time change accurate after a later edit (%s)",
    async (action) => {
      scope.mockSession.setAsAdmin({ id: volunteerId });
      await update([volunteerId], []);
      await save({
        updatedSchedules: [{ id: scheduleId, localStartTime: "09:00" }],
      });
      const pending = latest();
      if (action === "move again")
        await save({
          updatedSchedules: [{ id: scheduleId, localStartTime: "08:00" }],
        });
      else if (action === "unassign") await update([], [volunteerId]);
      else await save({ endedSchedules: [{ id: scheduleId }] });

      await execute(pending);
      expect(mail.sentEmails.map((email) => email.text)).toEqual(
        action === "move again"
          ? [expect.stringContaining("On Jul 15, 22, 8–11AM")]
          : [],
      );
    },
  );

  it("omits started shifts and suppresses an empty assignment at delivery", async () => {
    await update([volunteerId], []);
    const now = vi
      .spyOn(Temporal.Now, "instant")
      .mockReturnValue(Temporal.Instant.from(`${year}-07-15T17:00Z`));
    await execute();
    expect(mail.sentEmails[0]?.text).toContain("On Jul 22, 10–11AM");
    now.mockReturnValue(Temporal.Instant.from(`${year}-07-22T19:00Z`));
    await execute();
    expect(mail.sentEmails).toHaveLength(1);
  });

  it("rolls back the assignment when enqueueing fails", async () => {
    vi.spyOn(jobs, "run").mockRejectedValueOnce(new Error("queue unavailable"));
    await expect(update([volunteerId], [])).rejects.toThrow(
      "queue unavailable",
    );
    expect(
      await scope.db
        .select()
        .from(volunteerToSchedule)
        .where(eq(volunteerToSchedule.scheduleId, scheduleId)),
    ).toHaveLength(0);
  });

  it("does not enqueue unchanged assignments", async () => {
    await update([volunteerId], []);
    await update([volunteerId], []);
    expect(queued()).toHaveLength(1);
  });

  it("does not notify net-zero insert/remove changes", async () => {
    await update([volunteerId], [volunteerId]);
    expect(queued()).toHaveLength(0);
  });

  it("formats each schedule recurrence and time range", async () => {
    const { schedules } = await classes.getClass(classId);
    for (const schedule of schedules) {
      scheduleId = schedule.id;
      await update([volunteerId], []);
      await execute();
    }
    expect(mail.sentEmails.map((email) => email.text)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/On Jul 15, 22, 10–11AM/),
        expect.stringContaining("Weekly on Mondays, 10–11AM"),
        expect.stringContaining("Every other week on Tuesday, 10–11AM"),
        expect.stringContaining("Monthly on the 2nd Wednesday, 10–11AM"),
      ]),
    );
  });

  it("describes removal from one schedule while retaining another", async () => {
    const other = (await classes.getClass(classId)).schedules.find(
      (s) => s.id !== scheduleId,
    )!;
    const input = updateInput([volunteerId], []);
    input.updatedSchedules[0]!.id = other.id;
    await classes.updateClass(input);
    await update([volunteerId], []);
    await update([], [volunteerId]);
    await execute();
    expect(mail.sentEmails).toHaveLength(1);
    expect(mail.sentEmails[0]).toMatchObject({
      subject: "Schedule assignment removed: Assignment class",
      text: expect.stringMatching(
        /removed from the following volunteer schedule for/i,
      ),
    });
    expect(
      (await classes.getClass(classId)).schedules.find((s) => s.id === other.id)
        ?.volunteers,
    ).toHaveLength(1);
    expect(mail.sentEmails[0]).toMatchObject({
      text: expect.stringContaining("Removed schedule"),
    });
  });

  it.each(["added", "removed"] as const)(
    "rechecks current membership for stale %s jobs",
    async (change) => {
      await update([volunteerId], []);
      let old = latest();
      await update([], [volunteerId]);
      if (change === "removed") {
        old = latest();
        await update([volunteerId], []);
      }
      await execute(old);
      expect(mail.sentEmails).toHaveLength(0);
    },
  );

  it.each(["inactive", "unpublished term", "unpublished class"])(
    "revalidates %s at delivery",
    async (state) => {
      await update([volunteerId], []);
      if (state === "inactive")
        await scope.db
          .update(user)
          .set({ status: "inactive" })
          .where(eq(user.id, volunteerId));
      if (state === "unpublished term") await terms.unpublishTerm(termId);
      if (state === "unpublished class")
        await scope.db
          .update(course)
          .set({ published: false })
          .where(eq(course.id, classId));
      await execute();
      expect(mail.sentEmails).toHaveLength(0);
    },
  );

  it("throws SMTP failures for pg-boss to retry and drops stale jobs on retry", async () => {
    await update([volunteerId], []);
    const old = latest();
    vi.spyOn(mail, "send").mockRejectedValueOnce(new Error("SMTP unavailable"));
    await expect(execute(old)).rejects.toThrow("SMTP unavailable");
    await update([], [volunteerId]);
    await execute(old);
    expect(mail.sentEmails).toHaveLength(0);
    await execute();
    expect(mail.sentEmails).toHaveLength(1);
    expect(mail.sentEmails[0]?.subject).toContain("removed");
  });

  it("releases domain locks and the database connection before a stalled SMTP send", async () => {
    await update([volunteerId], []);
    let release!: () => void;
    let entered = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(mail, "send").mockImplementationOnce(async () => {
      entered = true;
      await gate;
      return { messageId: "delayed-smtp" };
    });
    const connection = postgres(env.DATABASE_URL, { max: 1 });
    let completed = false;
    const delivery = execute().then(() => {
      completed = true;
    });
    try {
      await vi.waitFor(() => expect(entered).toBe(true));
      await connection.begin(async (tx) => {
        await tx`SET LOCAL lock_timeout = '500ms'`;
        await tx`UPDATE term SET term_name = term_name WHERE id = ${termId}`;
        await tx`UPDATE course SET name = name WHERE id = ${classId}`;
        await tx`UPDATE schedule SET preferred_volunteer_count = preferred_volunteer_count WHERE id = ${scheduleId}`;
        await tx`UPDATE "user" SET name = name WHERE id = ${volunteerId}`;
      });
      // Exercise the real save path using the test pool's single connection.
      await update([], [volunteerId]);
      expect(latest().change).toBe("removed");
      expect(completed).toBe(false);
    } finally {
      release();
      await delivery.finally(() => connection.end());
    }
  });

  it("does not retrospectively enqueue draft class assignments", async () => {
    await scope.db
      .update(course)
      .set({ published: false })
      .where(eq(course.id, classId));
    await update([volunteerId], []);
    await scope.db
      .update(course)
      .set({ published: true })
      .where(eq(course.id, classId));
    expect(queued()).toHaveLength(0);
  });

  it("does not retrospectively enqueue unpublished term assignments", async () => {
    await terms.unpublishTerm(termId);
    await update([volunteerId], []);
    await terms.publishTerm(termId);
    expect(queued()).toHaveLength(0);
  });

  it("does not enqueue additional jobs for hidden edits after an earlier published edit", async () => {
    await update([volunteerId], []);
    await terms.unpublishTerm(termId);
    await update([], [volunteerId]);
    await update([volunteerId], []);
    await terms.publishTerm(termId);
    expect(queued()).toHaveLength(1);
  });

  it("delivers additions and removals through the real pg-boss worker", async () => {
    const container = scope.container.createScope();
    const realJobs = new JobService({ container, env });
    container.register({ jobService: asValue<IJobService>(realJobs) });
    const realClasses = container.resolve<IClassService>("classService");
    try {
      await realJobs.start();
      await realClasses.updateClass(updateInput([volunteerId], []));
      await vi.waitFor(() => expect(mail.sentEmails).toHaveLength(1), {
        timeout: 10_000,
      });
      expect(mail.sentEmails[0]?.subject).toContain("New schedule assignment");
      await realClasses.updateClass(updateInput([], [volunteerId]));
      await vi.waitFor(() => expect(mail.sentEmails).toHaveLength(2), {
        timeout: 10_000,
      });
      expect(mail.sentEmails[1]?.subject).toContain("removed");
    } finally {
      await realJobs.stop().catch(() => undefined);
      await container.dispose().catch(() => undefined);
      await scope.db.execute(sql`DROP SCHEMA IF EXISTS pgboss CASCADE`);
    }
  });
});
