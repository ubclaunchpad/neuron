import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { asClass, asValue } from "awilix";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { env } from "@/env";
import {
  CreateClass,
  UpdateClass,
  type UpdateClassInput,
} from "@/models/api/class";
import { appRouter } from "@/server/api/root";
import { checkShiftNotificationsJob } from "@/server/jobs/definitions/check-shift-notifications.job";
import {
  getNotificationDeliveryPolicy,
  notificationDeliveryPolicies,
} from "@/server/notifications/delivery-policies";
import { MigrationsFolder } from "@/server/db/migration-config";
import * as schema from "@/server/db/schema";
import {
  coverageRequest,
  instructorToShift,
  shift,
  shiftAttendance,
  term,
  user,
  volunteer,
  volunteerToSchedule,
  volunteerToShift,
} from "@/server/db/schema";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import { getEffectiveShiftVolunteers } from "@/server/services/entity/shiftQueries";
import {
  type INotificationEventService,
  NotificationEventService,
} from "@/server/services/notificationEventService";
import type { MockCurrentSessionService } from "../mocks/mock-current-session-service";
import type { MockNotificationService } from "../mocks/mock-notification-services";
import { createTestContainer } from "../test-container";

// Mondays at 10 AM in Vancouver. Staffing edits happen as the third one starts.
const dates = {
  past: "2099-09-07",
  cancelled: "2099-09-14",
  started: "2099-09-21",
  next: "2099-09-28",
  later: "2099-10-05",
};
type Meeting = keyof typeof dates;
const now = Temporal.Instant.from("2099-09-21T17:00:00Z");

describe("shift staffing", () => {
  let queries = 0;
  const conn = postgres(env.DATABASE_URL, { max: 4, onnotice: () => {} });
  const db = drizzle(conn, {
    schema,
    logger: { logQuery: () => void queries++ },
  });
  const container = createTestContainer();
  container.register({
    db: asValue(db),
    notificationEventService: asClass<INotificationEventService>(
      NotificationEventService,
    ).singleton(),
  });
  const { classService, shiftService, termService, coverageService } =
    container.cradle;
  const session = container.cradle
    .currentSessionService as MockCurrentSessionService;
  const notifications = container.cradle
    .notificationService as MockNotificationService;
  const caller = appRouter.createCaller(container.cradle);

  let termId: string;
  let admin: string, oldVol: string, newVol: string, keptVol: string;
  let oldInst: string, newInst: string;
  let userIds: string[] = [];

  async function addUser(role: "admin" | "volunteer" | "instructor") {
    const id = randomUUID();
    await db.insert(user).values({
      id,
      role,
      name: "Test",
      lastName: id,
      email: `${id}@test.com`,
      status: "active",
      emailVerified: true,
    });
    if (role === "volunteer") await db.insert(volunteer).values({ userId: id });
    userIds.push(id);
    return id;
  }

  const setNow = (instant: Temporal.Instant) => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(instant);
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(
      instant.toZonedDateTimeISO("America/Vancouver").toPlainDate(),
    );
  };

  beforeEach(async () => {
    setNow(Temporal.Instant.from("2099-09-01T17:00:00Z"));
    admin = await addUser("admin");
    [oldVol, newVol, keptVol] = [
      await addUser("volunteer"),
      await addUser("volunteer"),
      await addUser("volunteer"),
    ];
    [oldInst, newInst] = [
      await addUser("instructor"),
      await addUser("instructor"),
    ];
    session.setAsAdmin({ id: admin });
    termId = await termService.createTerm({
      name: "Fall",
      startDate: "2099-09-01",
      endDate: "2099-10-31",
      holidays: [],
    });
    await termService.publishTerm(termId);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    notifications.clear();
    await db.delete(term).where(eq(term.id, termId));
    await db.delete(user).where(inArray(user.id, userIds));
    userIds = [];
  });

  afterAll(async () => {
    await container.dispose();
    await conn.end();
  });

  async function publishClass({
    localStartTime = "10:00",
    volunteerUserIds = [oldVol, keptVol],
    weekly = false,
  } = {}) {
    const classId = await classService.createClass(
      CreateClass.parse({
        termId,
        name: "Math",
        category: "Literacy",
        schedules: [
          {
            localStartTime,
            localEndTime: localStartTime.replace(":00", ":50"),
            preferredVolunteerCount: 2,
            // Both give the same meetings, but only a weekly rule can be extended.
            ...(weekly
              ? {
                  rule: { type: "weekly", weekday: "MO", interval: 1 },
                  effectiveEnd: dates.later,
                }
              : { rule: { type: "single", extraDates: Object.values(dates) } }),
            volunteerUserIds,
            instructorUserIds: [oldInst],
          },
        ],
      }),
    );
    await classService.publishClass(classId);
    const rows = await db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId));
    const ids = Object.fromEntries(
      Object.entries(dates).map(([meeting, date]) => [
        meeting,
        rows.find((row) => row.date === date)!.id,
      ]),
    ) as Record<Meeting, string>;
    return { classId, scheduleId: rows[0]!.scheduleId, ids };
  }
  type Published = Awaited<ReturnType<typeof publishClass>>;

  async function save(input: UpdateClassInput) {
    session.setAsAdmin({ id: admin });
    const { revision } = await classService.getClass(input.id);
    const request = UpdateClass.parse({ revision, ...input });
    const reviewed = await classService.previewClass(request);
    await classService.updateClass({ ...request, reviewed });
  }

  const editStaff = (
    { classId, scheduleId }: Published,
    change: Omit<
      NonNullable<UpdateClassInput["updatedSchedules"]>[number],
      "id"
    >,
  ) =>
    save({
      id: classId,
      updatedSchedules: [{ id: scheduleId, ...change }],
    });

  // Swap the old volunteer and instructor for the new ones.
  const staffSwap = () => ({
    addedVolunteerUserIds: [newVol],
    removedVolunteerUserIds: [oldVol],
    addedInstructorUserIds: [newInst],
    removedInstructorUserIds: [oldInst],
  });
  const swapStaff = (published: Published) => editStaff(published, staffSwap());

  const requestCoverage = (shiftId: string, volunteerId = oldVol) => {
    session.setAsVolunteer({ id: volunteerId });
    return coverageService.createCoverageRequest(volunteerId, {
      shiftId,
      category: "conflict",
      details: "Exam",
    });
  };
  const cover = (requestId: string, volunteerId: string) => {
    session.setAsVolunteer({ id: volunteerId });
    return coverageService.fulfillCoverageRequest(volunteerId, requestId);
  };

  // Every reader has to agree on who is responsible for a shift.
  async function staffOf(shiftId: string) {
    const [model] = await shiftService.getShiftsByIds([shiftId]);
    const volunteers = model!.volunteers.map(({ id }) => id).sort();
    const effective = await getEffectiveShiftVolunteers(db, shiftId);
    if (!model!.canceled)
      expect(effective.map(({ userId }) => userId).sort()).toEqual(volunteers);
    return { volunteers, instructors: model!.instructors.map(({ id }) => id) };
  }

  const monthFor = async (id: string) => {
    if ([oldInst, newInst].includes(id)) session.setAsInstructor({ id });
    else session.setAsVolunteer({ id });
    const months = await Promise.all(
      ["2099-09", "2099-10"].map((cursor) => caller.shift.list({ cursor })),
    );
    return months.flatMap(({ shifts }) => shifts.map(({ id }) => id));
  };

  it("keeps staff and access on started and cancelled shifts and moves the rest", async () => {
    const published = await publishClass();
    const { ids } = published;
    await shiftService.cancelShift({
      shiftId: ids.cancelled,
      cancelReason: "Weather",
    });
    setNow(now);
    await swapStaff(published);

    const before = {
      volunteers: [oldVol, keptVol].sort(),
      instructors: [oldInst],
    };
    const after = {
      volunteers: [newVol, keptVol].sort(),
      instructors: [newInst],
    };
    for (const id of [ids.past, ids.cancelled, ids.started])
      expect(await staffOf(id)).toEqual(before);
    for (const id of [ids.next, ids.later])
      expect(await staffOf(id)).toEqual(after);

    // Calendars omit the cancelled shift for everyone.
    const history = [ids.past, ids.started];
    const upcoming = [ids.next, ids.later];
    expect(await monthFor(oldVol)).toEqual(history);
    expect(await monthFor(newVol)).toEqual(upcoming);
    expect(await monthFor(keptVol)).toEqual([...history, ...upcoming]);
    expect(await monthFor(oldInst)).toEqual(history);
    expect(await monthFor(newInst)).toEqual(upcoming);

    // Contact details follow the shift, not the schedule's current staff.
    for (const [oldId, newId, login] of [
      [oldVol, newVol, (id: string) => session.setAsVolunteer({ id })],
      [oldInst, newInst, (id: string) => session.setAsInstructor({ id })],
    ] as const) {
      for (const [viewer, shiftId, visible] of [
        [oldId, ids.past, true],
        [oldId, ids.next, false],
        [oldId, ids.cancelled, true],
        [newId, ids.past, false],
        [newId, ids.cancelled, false],
        [newId, ids.next, true],
      ] as const) {
        login(viewer);
        const detail = await caller.shift.byId({ shiftId });
        expect(detail.volunteers !== undefined).toBe(visible);
        if (shiftId === ids.cancelled)
          expect(detail.cancelReason).toBe(visible ? "Weather" : undefined);
      }
    }

    // The removed volunteer can still check in to the shift in progress.
    session.setAsVolunteer({ id: newVol });
    await expect(
      caller.shift.checkIn({ shiftId: ids.started }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    session.setAsVolunteer({ id: oldVol });
    expect(await caller.shift.checkIn({ shiftId: ids.started })).toMatchObject({
      status: "present",
    });
  });

  it("notifies the people on each shift", async () => {
    const published = await publishClass();
    const { ids } = published;
    const remind = (recipientUserId: string) =>
      db.transaction((tx) =>
        notificationDeliveryPolicies["shift.reminder"].prepareEmail!(tx, {
          context: {
            shiftId: ids.next,
            className: "Math",
            shiftDate: dates.next,
            shiftTime: "10:00",
          },
          recipientUserId,
        }),
      );
    expect(await remind(oldVol)).not.toBeNull();
    setNow(now);
    await swapStaff(published);
    // An email queued before the edit no longer goes to someone who left.
    expect(await remind(oldVol)).toBeNull();
    expect(await remind(newVol)).not.toBeNull();

    await checkShiftNotificationsJob.handler(
      { shiftId: ids.started, checkType: "no-checkin" },
      { container, cradle: container.cradle },
    );
    expect(notifications.calls.at(-1)).toMatchObject({
      type: "shift.no-checkin",
      context: {
        volunteerCount: 2,
        volunteerNames: expect.stringContaining(oldVol),
      },
    });

    await shiftService.cancelShift({
      shiftId: ids.next,
      cancelReason: "Weather",
    });
    const audience = JSON.stringify(notifications.calls.at(-1)!.audience);
    for (const id of [newVol, keptVol, newInst]) expect(audience).toContain(id);
    for (const id of [oldVol, oldInst]) expect(audience).not.toContain(id);
  });

  it("sends a series summary to the schedule's staff, not an early arrival who left", async () => {
    const published = await publishClass();
    const { classId, scheduleId, ids } = published;
    setNow(Temporal.Instant.from("2099-09-28T16:55:00Z"));
    session.setAsVolunteer({ id: oldVol });
    await caller.shift.checkIn({ shiftId: ids.next });
    await swapStaff(published);
    notifications.clear();
    await save({
      id: classId,
      revision: (await classService.getClass(classId)).revision,
      endedSchedules: [{ id: scheduleId }],
    });
    const notified = (id: string) =>
      notifications.calls
        .filter(({ audience }) => JSON.stringify(audience).includes(id))
        .map(({ idempotencyKey }) => idempotencyKey);
    for (const id of [newVol, keptVol, newInst])
      expect(notified(id)).toEqual([`shift-cancelled-${ids.next}`]);
    expect(notified(oldVol)).toEqual([`shift-activity-cancelled-${ids.next}`]);
  });

  it.each([
    { when: "leaving", sameSave: true },
    { when: "after leaving", sameSave: false },
  ])(
    "tells an early arrival $when that their shift moved",
    async ({ sameSave }) => {
      const published = await publishClass();
      const { ids } = published;
      // Joining the schedule replaces the notice for the shift they cover.
      await cover(await requestCoverage(ids.later, keptVol), newVol);
      setNow(Temporal.Instant.from("2099-09-28T16:55:00Z"));
      session.setAsVolunteer({ id: oldVol });
      await caller.shift.checkIn({ shiftId: ids.next });
      if (!sameSave) await swapStaff(published);
      notifications.clear();
      await editStaff(published, {
        ...(sameSave && staffSwap()),
        localStartTime: "10:30",
        localEndTime: "11:20",
      });
      // Everyone else hears about it with the rest of their schedule.
      expect(notifications.calls).toMatchObject([
        {
          type: "shift.moved",
          audience: { kind: "user", userId: oldVol },
          context: { shiftId: ids.next },
        },
      ]);
      const { context } = notifications.calls[0]!;
      const deliver = (userId: string) =>
        db.transaction((tx) =>
          getNotificationDeliveryPolicy("shift.moved")!.prepareFanout(tx, {
            context,
            audience: { kind: "user", userId },
          }),
        );
      expect(await deliver(oldVol)).toEqual({ context });
      expect(await deliver(admin)).toBeNull();
    },
  );

  it("refuses to delete an instructor who has past shifts", async () => {
    const published = await publishClass();
    const { userService } = container.cradle;
    setNow(now);
    await swapStaff(published);
    await expect(userService.deleteInstructor(oldInst)).rejects.toThrow(
      "Deactivate their account instead",
    );
    expect((await staffOf(published.ids.past)).instructors).toEqual([oldInst]);

    // The new instructor has only upcoming shifts.
    await userService.deleteInstructor(newInst);
    expect((await staffOf(published.ids.next)).instructors).toEqual([]);
  });

  it("refuses to delete an instructor whose upcoming shift was cancelled", async () => {
    const { ids } = await publishClass();
    await shiftService.cancelShift({
      shiftId: ids.next,
      cancelReason: "Weather",
    });
    await expect(
      container.cradle.userService.deleteInstructor(oldInst),
    ).rejects.toThrow("Deactivate their account instead");
    expect((await staffOf(ids.next)).instructors).toEqual([oldInst]);
  });

  // Lock a shift, wait for `blocked` to queue behind it, then run `first`.
  async function whileWaiting(
    shiftId: string,
    blocked: () => Promise<unknown>,
    first: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => unknown,
  ) {
    const pending = await db.transaction(async (tx) => {
      await tx
        .select()
        .from(shift)
        .where(eq(shift.id, shiftId))
        .for("no key update");
      const [backend] = await tx.execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`,
      );
      const settled = Promise.allSettled([blocked()]);
      await vi.waitFor(async () => {
        const waiting = await db.execute(
          sql`select 1 from pg_stat_activity where ${backend!.pid} = any(pg_blocking_pids(pid))`,
        );
        expect(waiting).toHaveLength(1);
      });
      await first(tx);
      return { settled };
    });
    return (await pending.settled)[0];
  }

  it("keeps a check-in that commits while the staffing edit waits", async () => {
    const published = await publishClass();
    const { ids } = published;
    const edit = await whileWaiting(
      ids.next,
      () => swapStaff(published),
      (tx) =>
        tx
          .insert(shiftAttendance)
          .values({ shiftId: ids.next, userId: oldVol, status: "present" }),
    );
    expect(edit.status).toBe("fulfilled");
    expect((await staffOf(ids.next)).volunteers).toContain(oldVol);
    expect((await staffOf(ids.later)).volunteers).not.toContain(oldVol);
  });

  it("keeps the staff of a shift that starts while the staffing edit waits", async () => {
    const published = await publishClass();
    const { ids } = published;
    setNow(Temporal.Instant.from("2099-09-28T16:59:59Z"));
    const edit = await whileWaiting(
      ids.next,
      () => swapStaff(published),
      () => setNow(Temporal.Instant.from("2099-09-28T17:00:01Z")),
    );
    expect(edit.status).toBe("fulfilled");
    expect(await staffOf(ids.next)).toEqual({
      volunteers: [oldVol, keptVol].sort(),
      instructors: [oldInst],
    });
    expect(await staffOf(ids.later)).toEqual({
      volunteers: [newVol, keptVol].sort(),
      instructors: [newInst],
    });
  });

  it("keeps the staff of a shift cancelled while the staffing edit waits", async () => {
    const published = await publishClass();
    const { ids } = published;
    const edit = await whileWaiting(
      ids.next,
      () => swapStaff(published),
      (tx) =>
        shiftService.cancelShift(
          { shiftId: ids.next, cancelReason: "Weather" },
          tx,
        ),
    );
    expect(edit.status).toBe("fulfilled");
    expect(await staffOf(ids.next)).toEqual({
      volunteers: [oldVol, keptVol].sort(),
      instructors: [oldInst],
    });
    expect(await staffOf(ids.later)).toEqual({
      volunteers: [newVol, keptVol].sort(),
      instructors: [newInst],
    });
  });

  it("rejects a coverage request from someone removed while it waits", async () => {
    const { scheduleId, ids } = await publishClass();
    const request = await whileWaiting(
      ids.next,
      () => requestCoverage(ids.next),
      async (tx) => {
        await tx
          .delete(volunteerToSchedule)
          .where(eq(volunteerToSchedule.volunteerUserId, oldVol));
        await shiftService.syncUpcomingStaff(scheduleId, tx);
      },
    );
    expect(request).toMatchObject({
      status: "rejected",
      reason: { message: expect.stringContaining("assigned to volunteer") },
    });
  });

  it("lists, opens and searches coverage by each shift's staff", async () => {
    const published = await publishClass();
    const { ids } = published;
    const nextId = await requestCoverage(ids.next, keptVol);
    const laterId = await requestCoverage(ids.later, keptVol);
    const available = async (volunteerId: string) => {
      session.setAsVolunteer({ id: volunteerId });
      const { data } = await caller.coverage.list({ involvement: "available" });
      return data.map(({ id }) => id);
    };
    const contacts = async (volunteerId: string, id: string) => {
      session.setAsVolunteer({ id: volunteerId });
      const detail = await caller.coverage.byId({ coverageRequestId: id });
      return detail.shift.volunteers !== undefined;
    };
    expect(await available(oldVol)).toEqual([]);

    // The next shift starts before the edit, so only the later one changes hands.
    setNow(Temporal.Instant.from("2099-09-28T17:01:00Z"));
    await swapStaff(published);
    expect(await contacts(oldVol, nextId)).toBe(true);
    expect(await contacts(oldVol, laterId)).toBe(false);
    expect(await contacts(newVol, laterId)).toBe(true);
    expect(await available(newVol)).not.toContain(laterId);
    expect(await available(oldVol)).toContain(laterId);

    session.setAsAdmin({ id: admin });
    const search = async (name: string) =>
      (await caller.coverage.list({ search: name })).data.map(({ id }) => id);
    expect(await search(oldInst)).toEqual([nextId]);
    expect(await search(newInst)).toEqual([laterId]);
  });

  it("keeps accepted coverage when the requester leaves and returns", async () => {
    const published = await publishClass();
    const { ids } = published;
    const sub = await addUser("volunteer");
    const requestId = await requestCoverage(ids.next);
    await cover(requestId, sub);

    await editStaff(published, { removedVolunteerUserIds: [oldVol] });
    expect((await staffOf(ids.next)).volunteers).toEqual([keptVol, sub].sort());
    expect((await staffOf(ids.later)).volunteers).toEqual([keptVol]);
    expect(await monthFor(sub)).toEqual([ids.next]);

    await editStaff(published, { addedVolunteerUserIds: [oldVol] });
    expect((await staffOf(ids.next)).volunteers).toEqual([keptVol, sub].sort());
    expect((await staffOf(ids.later)).volunteers).toEqual(
      [keptVol, oldVol].sort(),
    );
  });

  it("withdraws open requests on the shifts their requester leaves", async () => {
    const published = await publishClass();
    const { ids } = published;
    const started = await requestCoverage(ids.started);
    const next = await requestCoverage(ids.next);
    const other = await requestCoverage(ids.next, keptVol);
    setNow(now);
    await swapStaff(published);

    const requests = await db.select().from(coverageRequest);
    const state = (id: string) => requests.find((row) => row.id === id);
    expect(state(started)).toMatchObject({ status: "open", version: 1 });
    expect(state(next)).toMatchObject({ status: "withdrawn", version: 2 });
    expect(state(other)).toMatchObject({ status: "open", version: 1 });
    expect(await monthFor(oldVol)).not.toContain(ids.next);
  });

  it("keeps a request on a shift its requester stays on after checking in", async () => {
    const published = await publishClass();
    const { ids } = published;
    const next = await requestCoverage(ids.next);
    const later = await requestCoverage(ids.later);
    setNow(Temporal.Instant.from("2099-09-28T16:55:00Z"));
    await caller.shift.checkIn({ shiftId: ids.next });
    await swapStaff(published);

    const requests = await db.select().from(coverageRequest);
    const state = (id: string) => requests.find((row) => row.id === id);
    expect(state(next)).toMatchObject({ status: "open", version: 1 });
    expect(state(later)).toMatchObject({ status: "withdrawn", version: 2 });
  });

  it("keeps substitutes and withdrawn requesters on past shifts", async () => {
    const published = await publishClass();
    const { ids } = published;
    const sub = await addUser("volunteer");
    await cover(await requestCoverage(ids.past), sub);
    const withdrawn = await requestCoverage(ids.started);
    await coverageService.cancelCoverageRequest(oldVol, withdrawn);
    const cancelled = await requestCoverage(ids.cancelled);
    await cover(cancelled, sub);
    session.setAsAdmin({ id: admin });
    await shiftService.cancelShift({
      shiftId: ids.cancelled,
      cancelReason: "Weather",
    });

    setNow(now);
    await swapStaff(published);
    for (const id of [ids.past, ids.cancelled])
      expect((await staffOf(id)).volunteers).toEqual([keptVol, sub].sort());
    expect((await staffOf(ids.started)).volunteers).toEqual(
      [keptVol, oldVol].sort(),
    );
  });

  it("lists a volunteer who handed off the shift and then covered it", async () => {
    const { ids } = await publishClass();
    const sub = await addUser("volunteer");
    const incoming = await requestCoverage(ids.next, keptVol);
    const outgoing = await requestCoverage(ids.next, oldVol);
    await cover(outgoing, sub);
    await cover(incoming, oldVol);
    expect((await staffOf(ids.next)).volunteers).toEqual([oldVol, sub].sort());
  });

  it("asks only volunteers who are free on that shift to cover it", async () => {
    const math = await publishClass({ volunteerUserIds: [oldVol, keptVol] });
    const art = await publishClass({ volunteerUserIds: [newVol] });
    const music = await publishClass({
      localStartTime: "13:00",
      volunteerUserIds: [newVol],
    });
    const eligible = async (published: Published, meeting: Meeting) => {
      const [row] = await db
        .select()
        .from(shift)
        .where(eq(shift.id, published.ids[meeting]));
      return getEligibleCoverageVolunteerIds(db, {
        classId: music.classId,
        excludeUserId: oldVol,
        shiftStartAt: row!.startAt,
        shiftEndAt: row!.endAt,
      });
    };
    expect(await eligible(math, "next")).toEqual([]);

    // Handing off the overlapping shift frees them for that date only.
    const sub = await addUser("volunteer");
    await cover(await requestCoverage(art.ids.next, newVol), sub);
    expect(await eligible(math, "next")).toEqual([newVol]);
    expect(await eligible(math, "later")).toEqual([]);

    // So does leaving the class, but not for shifts that already started.
    setNow(now);
    await editStaff(art, { removedVolunteerUserIds: [newVol] });
    expect(await eligible(math, "later")).toEqual([newVol]);
    expect(await eligible(math, "started")).toEqual([]);

    // Covering takes the slot back.
    await cover(await requestCoverage(math.ids.later), newVol);
    expect(await eligible(math, "later")).toEqual([]);
  });

  it("gives a schedule added to a published class its own staff", async () => {
    const { classId, scheduleId, ids } = await publishClass();
    setNow(now);
    await save({
      id: classId,
      addedSchedules: [
        {
          localStartTime: "11:00",
          localEndTime: "11:50",
          preferredVolunteerCount: 2,
          rule: { type: "single", extraDates: [dates.next, dates.later] },
          volunteerUserIds: [newVol],
          instructorUserIds: [newInst],
        },
      ],
    });
    for (const id of Object.values(ids))
      expect((await staffOf(id)).volunteers).toEqual([keptVol, oldVol].sort());
    const added = (
      await db.select().from(shift).where(eq(shift.courseId, classId))
    ).filter((row) => row.scheduleId !== scheduleId);
    expect(added).toHaveLength(2);
    for (const { id } of added)
      expect(await staffOf(id)).toEqual({
        volunteers: [newVol],
        instructors: [newInst],
      });
  });

  it.each([
    {
      edit: "a new time",
      change: { localStartTime: "09:15" },
      after: undefined,
      cancelled: [],
      staffed: [dates.next, dates.later],
    },
    {
      edit: "the end of the schedule",
      change: {},
      after: dates.next,
      cancelled: [dates.later],
      staffed: [dates.next],
    },
  ])(
    "swaps staff in the same save as $edit",
    async ({ change, after, cancelled, staffed }) => {
      const { classId, scheduleId } = await publishClass({ weekly: true });
      setNow(now);
      notifications.clear();
      await save({
        id: classId,
        endedSchedules: after ? [{ id: scheduleId, after }] : [],
        updatedSchedules: [{ id: scheduleId, ...change, ...staffSwap() }],
      });

      const rows = await db
        .select()
        .from(shift)
        .where(eq(shift.courseId, classId))
        .orderBy(shift.date);
      expect(rows.filter((row) => row.canceled).map((row) => row.date)).toEqual(
        cancelled,
      );
      const upcoming = rows.filter(
        (row) => !row.canceled && row.date > dates.started,
      );
      expect(upcoming.map((row) => row.date)).toEqual(staffed);
      for (const row of rows)
        expect(await staffOf(row.id)).toEqual(
          upcoming.includes(row)
            ? { volunteers: [newVol, keptVol].sort(), instructors: [newInst] }
            : { volunteers: [oldVol, keptVol].sort(), instructors: [oldInst] },
        );

      // Cancellations are news to the people who had planned on those shifts.
      const notices = notifications.calls.filter(
        ({ type }) => type === "shift.cancelled",
      );
      expect(notices).toHaveLength(cancelled.length);
      for (const { audience } of notices) {
        for (const id of [oldVol, keptVol, oldInst])
          expect(JSON.stringify(audience)).toContain(id);
        for (const id of [newVol, newInst])
          expect(JSON.stringify(audience)).not.toContain(id);
      }
    },
  );

  it("keeps a shift's staff when its creation is retried", async () => {
    const { scheduleId, ids } = await publishClass();
    const [row] = await db.select().from(shift).where(eq(shift.id, ids.past));
    await db
      .insert(volunteerToSchedule)
      .values({ scheduleId, volunteerUserId: newVol });
    const retried = await shiftService.createShift({
      scheduleId,
      date: Temporal.PlainDate.from(row!.date),
      startAt: row!.startAt,
      endAt: row!.endAt,
    });
    expect(retried).toBe(ids.past);
    expect((await staffOf(ids.past)).volunteers).not.toContain(newVol);
  });

  it("loads a month with the same number of queries however many shifts it has", async () => {
    await publishClass();
    session.setAsAdmin({ id: admin });
    const measure = async () => {
      queries = 0;
      const { shifts } = await caller.shift.list({ cursor: "2099-09" });
      return { queries, shifts: shifts.length };
    };
    const one = await measure();
    expect(one.shifts).toBe(4);
    for (const localStartTime of ["12:00", "14:00", "16:00"])
      await publishClass({ localStartTime, volunteerUserIds: [newVol] });
    expect(await measure()).toEqual({ queries: one.queries, shifts: 16 });
  });

  it("publishes with the same number of queries however many shifts it has", async () => {
    const measure = async (extraDates: string[]) => {
      const classId = await classService.createClass(
        CreateClass.parse({
          termId,
          name: "Math",
          category: "Literacy",
          schedules: [
            {
              localStartTime: "10:00",
              localEndTime: "10:50",
              preferredVolunteerCount: 2,
              rule: { type: "single", extraDates },
              volunteerUserIds: [oldVol, keptVol],
              instructorUserIds: [oldInst],
            },
          ],
        }),
      );
      queries = 0;
      await classService.publishClass(classId);
      const used = queries;
      const rows = await db
        .select()
        .from(shift)
        .where(eq(shift.courseId, classId));
      expect(rows).toHaveLength(extraDates.length);
      return used;
    };
    const one = await measure([dates.past]);
    expect(await measure(Object.values(dates))).toBe(one);
  });

  it("backfills existing shifts from current staff and attendance", async () => {
    const published = await publishClass();
    const { ids } = published;
    const sub = await addUser("volunteer");
    await cover(await requestCoverage(ids.past), sub);
    await cover(await requestCoverage(ids.cancelled), sub);
    session.setAsAdmin({ id: admin });
    await shiftService.cancelShift({
      shiftId: ids.cancelled,
      cancelReason: "Weather",
    });
    await db.insert(shiftAttendance).values([
      { shiftId: ids.cancelled, userId: sub, status: "present" },
      { shiftId: ids.past, userId: sub, status: "present" },
      { shiftId: ids.past, userId: keptVol, status: "present" },
      { shiftId: ids.started, userId: oldVol, status: "present" },
    ]);
    setNow(now);
    await swapStaff(published);
    // The database clock isn't mocked, so move one shift into its past.
    await db
      .update(shift)
      .set({
        startAt: Temporal.Instant.from("2020-09-07T17:00:00Z"),
        endAt: Temporal.Instant.from("2020-09-07T17:50:00Z"),
      })
      .where(eq(shift.id, ids.past));
    const gone = await addUser("volunteer");
    // Older versions left these open when the requester was removed.
    const left = await db
      .insert(coverageRequest)
      .values(
        [ids.past, ids.next].map((shiftId) => ({
          shiftId,
          requestingVolunteerUserId: gone,
          category: "conflict" as const,
          details: "Exam",
        })),
      )
      .returning();
    await requestCoverage(ids.later, keptVol);
    const attendance = await db.select().from(shiftAttendance);
    const readCoverage = (from: Pick<typeof db, "select">) =>
      from.select().from(coverageRequest).orderBy(coverageRequest.id);
    const coverage = await readCoverage(db);

    const migration = readFileSync(
      `${MigrationsFolder}/0017_shift_staffing.sql`,
      "utf8",
    );
    const undo = new Error("undo");
    await db
      .transaction(async (tx) => {
        await tx.execute(
          sql`drop table volunteer_to_shift, instructor_to_shift`,
        );
        for (const statement of migration.split("--> statement-breakpoint"))
          await tx.execute(sql.raw(statement));

        const volunteers = async (shiftId: string) =>
          (
            await tx
              .select()
              .from(volunteerToShift)
              .where(eq(volunteerToShift.shiftId, shiftId))
          )
            .map((row) => row.volunteerUserId)
            .sort();
        const current = [keptVol, newVol].sort();
        // Attendance shows who else worked. A substitute is there as coverage.
        expect(await volunteers(ids.started)).toEqual(
          [...current, oldVol].sort(),
        );
        for (const id of [ids.past, ids.cancelled, ids.next, ids.later])
          expect(await volunteers(id)).toEqual(current);
        const instructors = await tx
          .select()
          .from(instructorToShift)
          .where(inArray(instructorToShift.shiftId, Object.values(ids)));
        expect(instructors).toHaveLength(5);
        expect(new Set(instructors.map((row) => row.instructorUserId))).toEqual(
          new Set([newInst]),
        );
        expect(await tx.select().from(shiftAttendance)).toEqual(attendance);
        expect(await readCoverage(tx)).toEqual(
          coverage.map((row) =>
            row.id === left[1]!.id
              ? { ...row, status: "withdrawn", version: row.version + 1 }
              : row,
          ),
        );
        throw undo;
      })
      .catch((error: unknown) => {
        if (error !== undo) throw error;
      });
  });
});
