import { readFileSync } from "node:fs";
import { MigrationsFolder } from "@/server/db/migration-config";
import { randomUUID } from "node:crypto";
import { asValue } from "awilix";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  CreateClass,
  UpdateClass,
  type UpdateClassInput,
} from "@/models/api/class";
import { UpdateTermInput } from "@/models/api/term";
import type { ShiftImpact, Weekday } from "@/models/api/schedule";
import * as schema from "@/server/db/schema";
import {
  term,
  course,
  schedule,
  shift,
  shiftAttendance,
  coverageRequest,
  user,
  volunteer,
} from "@/server/db/schema";
import { createTestContainer } from "../test-container";
import type { MockCurrentSessionService } from "../mocks/mock-current-session-service";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import {
  getClassNotificationRecipients,
  lockScheduleAssignmentForShare,
} from "@/server/services/entity/classQueries";
import { getListClass } from "@/models/class";

const base = {
  localStartTime: "10:00",
  localEndTime: "11:00",
  preferredVolunteerCount: 2,
};
const weekly = (weekday: Weekday) => ({
  ...base,
  rule: { type: "weekly" as const, weekday, interval: 1 },
});
const single = (...extraDates: string[]) => ({
  ...base,
  rule: { type: "single" as const, extraDates },
});
const startDate = "2099-09-01",
  endDate = "2099-10-31",
  cutoff = "2099-10-01";

describe("effective schedules", () => {
  const conn = postgres(env.DATABASE_URL, { max: 8, onnotice: () => {} });
  const db = drizzle(conn, { schema });
  const container = createTestContainer();
  container.register({ db: asValue(db) });
  const {
    classService: classes,
    termService: terms,
    shiftService: shifts,
  } = container.cradle;
  const actor = randomUUID();
  let termId: string;
  beforeEach(async () => {
    (
      container.cradle.currentSessionService as MockCurrentSessionService
    ).setAsAdmin({ id: actor });
    await db.insert(user).values({
      id: actor,
      role: "volunteer",
      name: "Volunteer",
      lastName: "Test",
      email: actor + "@test.com",
      status: "active",
      emailVerified: true,
    });
    await db.insert(volunteer).values({ userId: actor });
    termId = await terms.createTerm({
      name: "Fall",
      startDate,
      endDate,
      holidays: [],
    });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await db.delete(term).where(eq(term.id, termId));
    await db.delete(user).where(eq(user.id, actor));
  });
  afterAll(async () => {
    await container.dispose();
    await conn.end();
  });
  async function create(schedules: unknown, publish = true) {
    const id = await classes.createClass(
      CreateClass.parse({
        termId,
        name: "Math",
        category: "Literacy",
        schedules,
      }),
    );
    if (publish) await classes.publishClass(id);
    return classes.getClass(id);
  }
  const rows = (id: string) =>
    db
      .select()
      .from(shift)
      .where(eq(shift.courseId, id))
      .orderBy(shift.date, shift.id);
  /** Reads the revision like an editor that just opened. */
  const open = async (input: UpdateClassInput) =>
    UpdateClass.parse({
      revision: (await classes.getClass(input.id)).revision,
      ...input,
    });
  async function prepare(input: UpdateClassInput) {
    const request = await open(input);
    const reviewed = await classes.previewClass(request);
    return () => classes.updateClass({ ...request, reviewed });
  }
  const save = async (input: UpdateClassInput) => (await prepare(input))();
  const preview = async (input: UpdateClassInput) =>
    classes.previewClass(await open(input));
  const scheduleOf = async (classId: string, id: string) =>
    (await classes.getClass(classId)).schedules.find((s) => s.id === id)!;
  const days = (impact: ShiftImpact, kind: "move" | "cancel" | "create") =>
    impact.changes
      .filter((change) => change.kind === kind)
      .flatMap((change) => change.shifts.map(({ date }) => date))
      .sort();
  const clock = (at: Temporal.Instant) =>
    at
      .toZonedDateTimeISO(NEURON_TIMEZONE)
      .toPlainTime()
      .toString({ smallestUnit: "minute" });
  /** Vancouver's current day and time. */
  const setNow = (date: string, plainTime = "00:00") => {
    const day = Temporal.PlainDate.from(date);
    const now = day
      .toZonedDateTime({ timeZone: NEURON_TIMEZONE, plainTime })
      .toInstant();
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(day);
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(now);
    return now;
  };
  const editTerm = async (input: Partial<UpdateTermInput>) => {
    const request = UpdateTermInput.parse({
      id: termId,
      name: "Fall",
      ...input,
    });
    return terms.updateTerm({
      ...request,
      reviewed: await terms.previewTerm(request),
    });
  };

  // Sydney skips 2–3 AM on Sunday, October 4, 2099.
  it("refuses a class at a time the clocks skip, unless that day is a holiday", async () => {
    const early = {
      ...weekly("SU"),
      tzid: "Australia/Sydney",
      localStartTime: "02:15",
      localEndTime: "03:15",
    };
    const problem = /October 4, 2099.*2:15 a\.m\. Sydney time doesn't exist/;
    await expect(create([early], false)).rejects.toThrow(problem);

    const draft = await create([weekly("MO")], false);
    await expect(
      save({ id: draft.id, addedSchedules: [early] }),
    ).rejects.toThrow(problem);
    await expect(
      save({
        id: draft.id,
        updatedSchedules: [
          {
            id: draft.schedules[0]!.id,
            rule: early.rule,
            tzid: early.tzid,
            localStartTime: early.localStartTime,
            localEndTime: early.localEndTime,
          },
        ],
      }),
    ).rejects.toThrow(problem);

    const published = await create([weekly("MO")]);
    await expect(
      preview({ id: published.id, addedSchedules: [early] }),
    ).rejects.toThrow(problem);

    const skipped = await create([
      { ...early, holidays: [{ from: "2099-10-04", to: "2099-10-04" }] },
    ]);
    const dates = (await rows(skipped.id)).map((row) => row.date);
    expect(dates).toContain("2099-09-27");
    expect(dates).not.toContain("2099-10-04");
    expect(dates).toContain("2099-10-11");

    // A published schedule can't move there either.
    const { id, schedules } = await create([
      { ...early, localStartTime: "04:00", localEndTime: "05:00" },
    ]);
    const move = { id: schedules[0]!.id, localStartTime: "02:15" };
    await expect(preview({ id, updatedSchedules: [move] })).rejects.toThrow(
      problem,
    );
    await save({
      id,
      updatedSchedules: [{ ...move, timeAfter: "2099-10-04" }],
    });
    expect(
      (await rows(id)).map(({ date, startAt }) => [
        date,
        startAt.toZonedDateTimeISO(early.tzid).toPlainTime().toString(),
      ]),
    ).toContainEqual(["2099-10-11", "02:15:00"]);
  });

  it("cancels the shifts after a date, keeps the rest, and can stop earlier later on", async () => {
    const c = await create([weekly("MO")]);
    const id = c.schedules[0]!.id;
    const before = await rows(c.id);
    const kept = before.filter((s) => s.date <= "2099-10-12");
    await db
      .insert(shiftAttendance)
      .values({ shiftId: kept.at(-1)!.id, userId: actor, status: "present" });
    const end = async (after?: string, reason?: string) => {
      const input = { id: c.id, endedSchedules: [{ id, after, reason }] };
      const reviewed = await preview(input);
      await save(input);
      return days(reviewed, "cancel");
    };
    // The day itself stays, and so does everything between it and the next shift.
    expect(await end("2099-10-14", " Studio closed ")).toEqual([
      "2099-10-19",
      "2099-10-26",
    ]);
    expect((await rows(c.id)).slice(0, kept.length)).toEqual(kept);
    expect(await scheduleOf(c.id, id)).toMatchObject({
      endedFrom: "2099-10-19",
      status: { until: "2099-10-12", ended: false },
    });
    expect(getListClass(await classes.getClass(c.id)).schedules).toMatchObject([
      { id, until: "2099-10-12" },
    ]);
    expect(await end("2099-10-05")).toEqual(["2099-10-12"]);
    expect(await scheduleOf(c.id, id)).toMatchObject({
      endedFrom: "2099-10-12",
      status: { until: "2099-10-05" },
    });
    await end();
    expect((await rows(c.id)).every((s) => s.canceled)).toBe(true);
    // Each keeps the reason given at the time, if there was one.
    expect(
      (await rows(c.id)).slice(-3).map((s) => [s.date, s.cancelReason]),
    ).toEqual([
      ["2099-10-12", null],
      ["2099-10-19", "Studio closed"],
      ["2099-10-26", "Studio closed"],
    ]);
    expect((await rows(c.id)).map((s) => s.id)).toEqual(
      before.map((s) => s.id),
    );
    await expect(end()).rejects.toThrow("no shifts left to cancel");
    await expect(classes.deleteClass(c.id)).rejects.toThrow("history");
    await expect(terms.deleteTerm(termId)).rejects.toThrow("published");
  });

  it("refuses to change which days a published schedule meets", async () => {
    const c = await create([
      { ...weekly("MO"), holidays: [{ from: cutoff, to: cutoff }] },
      single(cutoff),
    ]);
    const before = await rows(c.id);
    const [monday, dates] = ["weekly", "single"].map(
      (type) => c.schedules.find((s) => s.rule.type === type)!.id,
    ) as [string, string];
    for (const change of [
      { id: monday, rule: weekly("TU").rule },
      { id: monday, rule: { ...weekly("MO").rule, interval: 2 } },
      { id: monday, effectiveStart: cutoff },
      { id: monday, effectiveEnd: "2099-10-12" },
      { id: monday, holidays: [] },
      { id: dates, rule: single(cutoff, "2099-10-02").rule },
      // Even together with a change that is allowed.
      { id: monday, effectiveEnd: "2099-10-12", localStartTime: "09:00" },
    ])
      await expect(
        save({ id: c.id, updatedSchedules: [change] }),
      ).rejects.toThrow("days and time zone of a published schedule");
    expect(await rows(c.id)).toEqual(before);
  });

  it("keeps natural expiry consistent for lists, staffing, coverage, recipients and delivery", async () => {
    const c = await create([
      { ...single(startDate), volunteerUserIds: [actor] },
      weekly("MO"),
    ]);
    const id = c.schedules.find((s) => s.rule.type === "single")!.id;
    setNow(startDate, "12:00");
    expect((await scheduleOf(c.id, id)).status).toMatchObject({
      ended: false,
      next: undefined,
      dates: [startDate],
    });
    expect(await getClassNotificationRecipients(db, c.id)).toHaveLength(1);
    setNow("2099-09-02");
    const detail = await classes.getClass(c.id);
    expect(detail.schedules.at(-1)).toMatchObject({
      id,
      status: { ended: true },
    });
    const result = await classes.getClassesForRequest({ term: termId });
    expect(result.classes).toEqual([getListClass(detail)]);
    expect(result.classes[0]?.schedules).toHaveLength(1);
    expect(await getClassNotificationRecipients(db, c.id)).toEqual([]);
    expect(
      await getEligibleCoverageVolunteerIds(db, {
        classId: c.id,
        excludeUserId: randomUUID(),
        shiftStartAt: Temporal.Instant.from("2099-10-08T10:00Z"),
        shiftEndAt: Temporal.Instant.from("2099-10-08T11:00Z"),
      }),
    ).toEqual([]);
    expect(
      (
        await db.transaction((tx) =>
          lockScheduleAssignmentForShare(tx, id, actor),
        )
      ).details,
    ).toBeUndefined();
    for (const change of [
      { removedVolunteerUserIds: [actor] },
      { localStartTime: "09:00" },
    ])
      await expect(
        save({ id: c.id, updatedSchedules: [{ id, ...change }] }),
      ).rejects.toThrow("ended");
    setNow("2099-11-01");
    expect(
      (await classes.getClassesForRequest({ term: termId })).classes[0],
    ).toMatchObject({ published: true, schedules: [] });
  });

  it.each([
    // 10 PM on October 1 there is 1 AM on October 2 in Vancouver.
    ["Pacific/Honolulu", "2099-10-02T07:30:00Z", "2099-10-02T19:00:00Z"],
    // October 2 starts there while it's still October 1 in Vancouver.
    ["Asia/Tokyo", "2099-10-01T12:00:00Z", "2099-10-01T16:00:00Z"],
  ])(
    "ends a schedule on its own zone's day in %s",
    async (tzid, last, after) => {
      const c = await create([
        {
          ...single(cutoff),
          localStartTime: "22:00",
          localEndTime: "23:00",
          tzid,
          effectiveEnd: cutoff,
          volunteerUserIds: [actor],
        },
      ]);
      const now = vi.spyOn(Temporal.Now, "instant");
      vi.spyOn(Temporal.Now, "plainDateISO").mockImplementation((zone) =>
        Temporal.Now.instant().toZonedDateTimeISO(zone!).toPlainDate(),
      );
      now.mockReturnValue(Temporal.Instant.from(last));
      const { id } = c.schedules[0]!;
      expect((await scheduleOf(c.id, id)).status?.ended).toBe(false);
      expect(await getClassNotificationRecipients(db, c.id)).toHaveLength(1);
      now.mockReturnValue(Temporal.Instant.from(after));
      expect((await scheduleOf(c.id, id)).status?.ended).toBe(true);
      expect(await getClassNotificationRecipients(db, c.id)).toEqual([]);
    },
  );

  it("moves shifts in their schedule's own zone, which publishing settles", async () => {
    const c = await create([{ ...weekly("MO"), tzid: "Asia/Tokyo" }]);
    const before = await rows(c.id);
    const id = c.schedules[0]!.id;
    await expect(
      preview({ id: c.id, updatedSchedules: [{ id, tzid: NEURON_TIMEZONE }] }),
    ).rejects.toThrow("time zone of a published schedule can't change");

    const input = {
      id: c.id,
      // An older name for the same zone changes nothing.
      updatedSchedules: [{ id, tzid: "Japan", localStartTime: "09:00" }],
    };
    expect(await preview(input)).toMatchObject({
      changes: [{ kind: "move", timeZone: "Asia/Tokyo" }],
    });
    await save(input);
    const after = await rows(c.id);
    // 9 AM on a Monday in Tokyo is still Sunday in Vancouver.
    expect(after).toEqual(
      before.map((row) => ({
        ...row,
        startAt: Temporal.Instant.from(`${row.date}T00:00:00Z`),
      })),
    );
    expect(await scheduleOf(c.id, id)).toMatchObject({
      rule: { tzid: "Asia/Tokyo" },
      status: { next: { date: after[0]!.date, start: "09:00:00" } },
    });
  });

  it("rejects a new schedule with an invalid role during preview", async () => {
    const c = await create([single(cutoff)]);
    const input = {
      id: c.id,
      addedSchedules: [{ ...single(cutoff), volunteerUserIds: [actor] }],
    };
    expect(days(await preview(input), "create")).toEqual([cutoff]);
    await db.update(user).set({ role: "admin" }).where(eq(user.id, actor));
    await expect(preview(input)).rejects.toThrow("Volunteer Test");
    expect(await rows(c.id)).toHaveLength(1);
  });

  it("starts a new schedule in a published class from today and never in the past", async () => {
    const c = await create([single("2099-10-30")]);
    setNow("2099-10-07", "12:00");
    const add = async (slot: object) => {
      const known = new Set((await rows(c.id)).map((s) => s.id));
      await save({
        id: c.id,
        addedSchedules: [{ ...weekly("WE"), ...slot }],
      });
      return (await rows(c.id)).filter((s) => !known.has(s.id));
    };
    // Today's 10 AM meeting has passed. Alternate weeks count from today.
    const every = await add({
      rule: { type: "weekly", weekday: "WE", interval: 2 },
    });
    expect(every.map((s) => s.date)).toEqual(["2099-10-21"]);
    expect(await scheduleOf(c.id, every[0]!.scheduleId)).toMatchObject({
      effectiveStart: "2099-10-07",
    });
    expect(
      (await add({ localStartTime: "13:00", localEndTime: "14:00" })).map(
        (s) => s.date,
      ),
    ).toEqual(["2099-10-07", "2099-10-14", "2099-10-21", "2099-10-28"]);
    // Past dates drop out of an explicit list, which then matches its shifts.
    const listed = await add({
      rule: single("2099-10-01", "2099-10-15").rule,
    });
    expect(listed.map((s) => s.date)).toEqual(["2099-10-15"]);
    expect((await scheduleOf(c.id, listed[0]!.scheduleId)).rule).toMatchObject({
      extraDates: ["2099-10-15"],
    });
    await expect(add({ effectiveStart: "2099-10-06" })).rejects.toThrow(
      "today or a later",
    );
    await expect(add({ effectiveEnd: "2099-10-10" })).rejects.toThrow(
      "no upcoming shifts",
    );
  });

  it("discards MWF drafts with no operational effects and publishes only the final Tue/Thu plan once", async () => {
    const c = await create([weekly("MO"), weekly("WE"), weekly("FR")], false);
    await save({
      id: c.id,
      deletedSchedules: c.schedules.map((s) => s.id),
      addedSchedules: [weekly("TU"), weekly("TH")],
    });
    expect(await rows(c.id)).toEqual([]);
    expect(
      await db.query.schedule.findMany({ where: eq(schedule.courseId, c.id) }),
    ).toHaveLength(2);
    await Promise.all([
      classes.publishClass(c.id),
      classes.publishAllClasses(),
    ]);
    const dates = (await rows(c.id)).map((s) => s.date);
    expect(dates).toHaveLength(18);
    expect(
      dates.every((d) => [2, 4].includes(Temporal.PlainDate.from(d).dayOfWeek)),
    ).toBe(true);
    expect(new Set(dates).size).toBe(dates.length);
  });
  it("replaces and clears a draft's holidays before they settle", async () => {
    const c = await create(
      [{ ...weekly("MO"), holidays: [{ from: cutoff, to: cutoff }] }],
      false,
    );
    const id = c.schedules[0]!.id;
    const set = async (holidays: { from: string; to: string }[] | null) => {
      await save({ id: c.id, updatedSchedules: [{ id, holidays }] });
      return (await scheduleOf(c.id, id)).holidays;
    };
    const day = { from: "2099-10-05", to: "2099-10-05" };
    expect(await set([day])).toEqual([day]);
    expect(await set(null)).toEqual([]);
    await classes.publishClass(c.id);
    expect((await rows(c.id)).map((s) => s.date)).toContain("2099-10-05");
  });
  it("cancels three schedules and adds two, with stable history", async () => {
    const c = await create([weekly("MO"), weekly("WE"), weekly("FR")]);
    const before = await rows(c.id);
    const request = UpdateClass.parse({
      id: c.id,
      revision: c.revision,
      endedSchedules: c.schedules
        .map((s) => ({ id: s.id, after: "2099-09-30" }))
        .reverse(),
      addedSchedules: [weekly("TU"), weekly("TH")].map((slot) => ({
        ...slot,
        effectiveStart: cutoff,
      })),
    });
    const impact = await classes.previewClass(request);
    expect(days(impact, "cancel")).toEqual(
      before.filter((s) => s.date >= cutoff).map((s) => s.date),
    );
    expect(await rows(c.id)).toEqual(before);
    await expect(classes.updateClass(request)).rejects.toThrow("Review");
    expect(await rows(c.id)).toEqual(before);
    await classes.updateClass({ ...request, reviewed: impact });
    await expect(classes.updateClass(request)).rejects.toThrow("Reload");
    const after = await rows(c.id);
    expect(after.filter((s) => s.date < cutoff)).toEqual(
      before.filter((s) => s.date < cutoff),
    );
    expect(after.filter((s) => s.canceled).map((s) => s.id)).toEqual(
      before.filter((s) => s.date >= cutoff).map((s) => s.id),
    );
    expect(
      after.filter((s) => !s.canceled && s.date >= cutoff).map((s) => s.date),
    ).toEqual(days(impact, "create"));
    expect(
      (await classes.getClass(c.id)).schedules
        .flatMap((s) => s.endedFrom ?? [])
        .sort(),
    ).toEqual(["2099-10-02", "2099-10-05", "2099-10-07"]);
  });
  it("moves the same shifts through repeated time changes", async () => {
    const dates = [cutoff, "2099-10-02", "2099-10-03", "2099-10-04"];
    const c = await create([
      {
        ...single(...dates),
        volunteerUserIds: [actor],
        holidays: [{ from: dates[2], to: dates[2] }],
      },
    ]);
    const id = c.schedules[0]!.id;
    const before = await rows(c.id);
    const manual = before[1]!;
    await shifts.cancelShift({ shiftId: manual.id, cancelReason: "Personal" });
    for (const localStartTime of ["10:15", "09:30"])
      await save({ id: c.id, updatedSchedules: [{ id, localStartTime }] });

    const all = await rows(c.id);
    expect(all.map((s) => s.id)).toEqual(before.map((s) => s.id));
    // Someone cancelled this one, so it keeps the time it had.
    expect(all.find((s) => s.id === manual.id)).toMatchObject({
      canceled: true,
      cancelReason: "Personal",
      startAt: manual.startAt,
    });
    const live = all.filter((s) => !s.canceled);
    expect(live.map((s) => s.date)).toEqual([cutoff, dates[3]]);
    for (const s of live)
      expect([clock(s.startAt), clock(s.endAt)]).toEqual(["09:30", "11:00"]);

    const saved = await classes.getClass(c.id);
    expect(saved.schedules).toHaveLength(1);
    expect(saved.schedules[0]).toMatchObject({
      id,
      durationMinutes: 90,
      rule: { localStartTime: "09:30:00" },
      holidays: c.schedules[0]!.holidays,
      volunteers: [{ id: actor }],
      status: { dates: [cutoff, dates[3]], later: undefined },
    });
    expect(getListClass(saved).schedules).toMatchObject([
      {
        id,
        until: undefined,
        localStartTime: "09:30:00",
        localEndTime: "11:00:00",
        rule: { type: "single", extraDates: [cutoff, dates[3]] },
      },
    ]);
    expect(
      (await classes.getClassesForRequest({ term: termId })).classes,
    ).toEqual([getListClass(saved)]);
  });

  it("starts a new time on a later shift and shows it only once it begins", async () => {
    const c = await create([{ ...weekly("MO"), effectiveStart: cutoff }]);
    const id = c.schedules[0]!.id;
    const times = async () =>
      (await rows(c.id)).map((s) => `${s.date.slice(5)} ${clock(s.startAt)}`);
    const move = (change: object) =>
      save({ id: c.id, updatedSchedules: [{ id, ...change }] });

    // The day doesn't have to be one of the schedule's own.
    await move({
      localStartTime: "09:00",
      localEndTime: "10:00",
      timeAfter: "2099-10-14",
    });
    expect(await times()).toEqual([
      "10-05 10:00",
      "10-12 10:00",
      "10-19 09:00",
      "10-26 09:00",
    ]);
    expect(await scheduleOf(c.id, id)).toMatchObject({
      status: {
        next: { date: "2099-10-05", start: "10:00:00", end: "11:00:00" },
        later: { date: "2099-10-19", start: "09:00:00", end: "10:00:00" },
      },
    });
    expect(
      getListClass(await classes.getClass(c.id)).schedules[0],
    ).toMatchObject({ localStartTime: "10:00:00", localEndTime: "11:00:00" });

    // Starting the same time later still wouldn't delay the planned change.
    await expect(
      move({
        localStartTime: "09:00",
        localEndTime: "10:00",
        timeAfter: "2099-10-19",
      }),
    ).rejects.toThrow("already run at this time");

    // Staff who join in between change nothing about the times.
    await move({ addedVolunteerUserIds: [actor] });
    // Leaving a time out keeps the next shift's, not the one saved for later.
    await move({ localStartTime: "10:30", timeAfter: "2099-10-05" });
    expect(await times()).toEqual([
      "10-05 10:00",
      "10-12 10:30",
      "10-19 10:30",
      "10-26 10:30",
    ]);
    // Keeping the current time past a planned change undoes the change.
    await move({ timeAfter: "2099-10-05" });
    expect(await times()).toEqual([
      "10-05 10:00",
      "10-12 10:00",
      "10-19 10:00",
      "10-26 10:00",
    ]);
    expect((await scheduleOf(c.id, id)).status?.later).toBeUndefined();
    await expect(
      move({ localStartTime: "09:00", timeAfter: "2099-10-26" }),
    ).rejects.toThrow("no shifts after");

    // With no date, the next shift is the first to move.
    setNow("2099-10-06");
    await move({ localStartTime: "09:00" });
    expect(await times()).toEqual([
      "10-05 10:00",
      "10-12 09:00",
      "10-19 09:00",
      "10-26 09:00",
    ]);
  });

  it("names explicit dates by the shifts that are left", async () => {
    const c = await create([single("2099-10-01", "2099-10-08", "2099-10-15")]);
    const id = c.schedules[0]!.id;
    const [first] = await rows(c.id);
    await shifts.cancelShift({ shiftId: first!.id, cancelReason: "" });
    const input = {
      id: c.id,
      endedSchedules: [{ id, after: "2099-10-08" }],
      updatedSchedules: [{ id, localStartTime: "09:00" }],
    };
    expect(
      (await preview(input)).changes.map(({ kind, label }) => [kind, label]),
    ).toEqual([
      ["cancel", "Oct 8, 15, 10–11AM"],
      ["move", "Oct 8, 15, 10–11AM"],
    ]);
    await save(input);
  });

  it("moves the shifts it keeps when the same save cancels the rest", async () => {
    const c = await create([{ ...weekly("MO"), effectiveStart: cutoff }]);
    const id = c.schedules[0]!.id;
    const input = {
      id: c.id,
      endedSchedules: [{ id, after: "2099-10-12" }],
      updatedSchedules: [
        { id, localStartTime: "10:30", addedVolunteerUserIds: [actor] },
      ],
    };
    const impact = await preview(input);
    expect(days(impact, "cancel")).toEqual(["2099-10-19", "2099-10-26"]);
    expect(days(impact, "move")).toEqual(["2099-10-05", "2099-10-12"]);
    await save(input);
    // The cancellation can cover every shift the new time was meant for.
    expect(
      (
        await preview({
          id: c.id,
          endedSchedules: [{ id, after: "2099-10-05" }],
          updatedSchedules: [
            { id, localStartTime: "09:00", timeAfter: "2099-10-07" },
          ],
        })
      ).changes.map(({ kind }) => kind),
    ).toEqual(["cancel"]);
    // One schedule keeps one name in the review, even once its times differ.
    await save({
      id: c.id,
      updatedSchedules: [
        { id, localStartTime: "10:45", timeAfter: "2099-10-05" },
      ],
    });
    expect(
      (
        await preview({
          id: c.id,
          endedSchedules: [{ id, after: "2099-10-05" }],
          updatedSchedules: [{ id, localStartTime: "09:00" }],
        })
      ).changes.map(({ label }) => label),
    ).toEqual(["Mondays weekly, 10:30–11AM", "Mondays weekly, 10:30–11AM"]);
    await save({
      id: c.id,
      updatedSchedules: [{ id, localStartTime: "10:30" }],
    });
    expect(
      (await rows(c.id)).map((s) => [s.canceled, clock(s.startAt)]),
    ).toEqual([
      [false, "10:30"],
      [false, "10:30"],
      [true, "10:00"],
      [true, "10:00"],
    ]);
    await expect(
      save({
        id: c.id,
        endedSchedules: [{ id }],
        updatedSchedules: [{ id, localStartTime: "09:00" }],
      }),
    ).rejects.toThrow("repeated schedule");
  });
  it("preserves raw recurrence and duration across unchanged fields, assignment, count and metadata edits", async () => {
    const c = await create([weekly("WE")]);
    const id = c.schedules[0]!.id;
    const original = await db.query.schedule.findFirst({
      where: eq(schedule.id, id),
    });
    const before = await rows(c.id);
    await save({
      id: c.id,
      updatedSchedules: [
        { id, ...weekly("WE"), effectiveEnd: null, effectiveStart: null },
      ],
    });
    expect((await classes.getClass(c.id)).revision).toBe(c.revision);
    await save({
      id: c.id,
      name: "Renamed",
      updatedSchedules: [
        { id, preferredVolunteerCount: 4, addedVolunteerUserIds: [actor] },
      ],
    });
    expect(
      await db.query.schedule.findFirst({ where: eq(schedule.id, id) }),
    ).toEqual({ ...original, preferredVolunteerCount: 4 });
    expect(await rows(c.id)).toEqual(before);
    for (const patch of [
      { localEndTime: "09:30" },
      { localStartTime: "11:01" },
      { localStartTime: "10:30:01" },
    ]) {
      await expect(
        save({ id: c.id, updatedSchedules: [{ id, ...patch }] }),
      ).rejects.toThrow(/after start|whole minutes/);
    }
  });
  it.each(["single", "weekly"])(
    "checks inherited bounds both ways on term edits and publication for %s",
    async (type) => {
      const slot = type === "single" ? single("2099-10-15") : weekly("MO");
      for (const direction of ["start", "end"]) {
        const c = await create(
          [
            {
              ...slot,
              ...(direction === "start"
                ? { effectiveStart: "2099-10-15" }
                : { effectiveEnd: "2099-09-15" }),
            },
          ],
          false,
        );
        const dates =
          direction === "start"
            ? { endDate: "2099-09-30" }
            : { startDate: "2099-10-01" };
        await expect(editTerm(dates)).rejects.toThrow("before its start");
        await db.update(term).set(dates).where(eq(term.id, termId));
        await expect(classes.publishClass(c.id)).rejects.toThrow(
          "before its start",
        );
        expect(await rows(c.id)).toEqual([]);
        await db
          .update(term)
          .set({ startDate, endDate })
          .where(eq(term.id, termId));
        await classes.deleteClass(c.id);
      }
    },
  );
  it("allows all-holiday publication, guards term bounds and validates merged holiday ranges and IDs", async () => {
    const day = { startsOn: cutoff, endsOn: cutoff };
    await editTerm({ addedHolidays: [day] });
    const c = await create([single(cutoff)]);
    expect(await rows(c.id)).toHaveLength(0);
    const id = (await terms.getTerm(termId)).holidays[0]!.id;
    await expect(editTerm({ endDate: "2099-11-01" })).rejects.toThrow("fixed");
    await expect(
      editTerm({ updatedHolidays: [{ id, startsOn: "2099-10-02" }] }),
    ).rejects.toThrow("holiday");
    await expect(
      editTerm({ updatedHolidays: [{ id }], deletedHolidays: [id] }),
    ).rejects.toThrow("repeated");
    await expect(editTerm({ deletedHolidays: [randomUUID()] })).rejects.toThrow(
      "Unknown",
    );
    const other = await terms.createTerm({
      name: "Other",
      startDate,
      endDate,
      holidays: [],
    });
    try {
      await expect(
        editTerm({ id: other, deletedHolidays: [id] }),
      ).rejects.toThrow("Unknown");
    } finally {
      await terms.deleteTerm(other);
    }
    await editTerm({ deletedHolidays: [id], published: true });
    expect(await rows(c.id)).toHaveLength(0);
  });
  it("rejects cross-owner, missing, duplicate and conflicting operations without partial metadata writes", async () => {
    const a = await create([single(cutoff)], false),
      b = await create([single(cutoff)], false);
    const id = a.schedules[0]!.id,
      foreign = b.schedules[0]!.id;
    for (const request of [
      { deletedSchedules: [foreign] },
      { deletedSchedules: [id, id] },
      { updatedSchedules: [{ id: randomUUID() }] },
      { updatedSchedules: [{ id }], deletedSchedules: [id] },
      { updatedSchedules: [{ id: foreign }] },
    ]) {
      await expect(save({ id: a.id, name: "Bad", ...request })).rejects.toThrow(
        "schedule",
      );
    }
    await classes.publishClass(a.id);
    await expect(
      save({ id: a.id, revision: 1, endedSchedules: [{ id: foreign }] }),
    ).rejects.toThrow("schedule");
    expect((await classes.getClass(a.id)).name).toBe("Math");
  });
  it("protects real dependent shifts on a legacy draft against every cascade", async () => {
    const c = await create([single(cutoff)], false);
    const id = c.schedules[0]!.id;
    const start = Temporal.Instant.from("2099-10-01T17:00Z");
    await shifts.createShift({
      scheduleId: id,
      startAt: start,
      endAt: start.add({ hours: 1 }),
      date: Temporal.PlainDate.from(cutoff),
    });
    await expect(save({ id: c.id, deletedSchedules: [id] })).rejects.toThrow(
      "shifts",
    );
    await expect(classes.deleteClass(c.id)).rejects.toThrow("shifts");
    await expect(terms.deleteTerm(termId)).rejects.toThrow("shifts");
    expect(await rows(c.id)).toHaveLength(1);
  });
  it.each(["ending", "term"] as const)(
    "allows a reviewed %s to cancel future coverage without losing early attendance",
    async (action) => {
      const c = await create([single(cutoff)]);
      const shiftId = (await rows(c.id))[0]!.id;
      const id = c.schedules[0]!.id;
      await db
        .insert(shiftAttendance)
        .values({ shiftId, userId: actor, status: "present" });
      await db.insert(coverageRequest).values([
        {
          shiftId,
          requestingVolunteerUserId: actor,
          status: "withdrawn",
          category: "other",
          details: "Prior request",
        },
        {
          shiftId,
          requestingVolunteerUserId: actor,
          status: action === "term" ? "resolved" : "open",
          coveredByVolunteerUserId: action === "term" ? actor : null,
          category: "other",
          details: "Current",
        },
      ]);
      const request = UpdateClass.parse({
        id: c.id,
        revision: c.revision,
        endedSchedules: [{ id }],
      });
      const holiday = UpdateTermInput.parse({
        id: termId,
        name: "Fall",
        addedHolidays: [{ startsOn: cutoff, endsOn: cutoff }],
      });
      const reviewed =
        action === "term"
          ? await terms.previewTerm(holiday)
          : await classes.previewClass(request);
      expect(reviewed.changes).toEqual([
        {
          kind: "cancel",
          label: action === "term" ? "Math" : "Oct 1, 10–11AM",
          ...(action === "ending" && { timeZone: NEURON_TIMEZONE }),
          shifts: [
            {
              id: shiftId,
              date: cutoff,
              attendance: 1,
              openRequests: action === "term" ? 0 : 1,
              coveredBy: action === "term" ? ["Volunteer Test"] : [],
            },
          ],
        },
      ]);
      expect(reviewed.activity).toHaveLength(2);
      expect((await rows(c.id))[0]!.canceled).toBe(false);
      const submit = (reviewed: ShiftImpact) =>
        action === "term"
          ? terms.updateTerm({ ...holiday, reviewed })
          : classes.updateClass({ ...request, reviewed });
      // Another shift on the same day needs its own review.
      const [change] = reviewed.changes;
      const other = { ...change!.shifts[0]!, id: randomUUID() };
      await expect(
        submit({ ...reviewed, changes: [{ ...change!, shifts: [other] }] }),
      ).rejects.toThrow("affected shifts changed");
      await submit(reviewed);
      expect((await rows(c.id)).find((s) => s.id === shiftId)?.canceled).toBe(
        true,
      );
      expect(
        await db
          .select()
          .from(coverageRequest)
          .where(eq(coverageRequest.shiftId, shiftId))
          .orderBy(coverageRequest.version),
      ).toMatchObject([
        { status: "withdrawn", version: 1 },
        { status: "cancelled", version: 2, details: "Current" },
      ]);
      expect(
        await db
          .select()
          .from(shiftAttendance)
          .where(eq(shiftAttendance.shiftId, shiftId)),
      ).toMatchObject([{ userId: actor, status: "present" }]);
      const window = await shifts.listWindow({ date: cutoff, courseId: c.id });
      expect(window.shifts).toHaveLength(0);
    },
  );
  it("keeps coverage and check-ins on a shift whose time changes", async () => {
    const c = await create([single(cutoff)]);
    const [before] = await rows(c.id);
    const shiftId = before!.id;
    await db
      .insert(shiftAttendance)
      .values({ shiftId, userId: actor, status: "present" });
    await db.insert(coverageRequest).values({
      shiftId,
      requestingVolunteerUserId: actor,
      coveredByVolunteerUserId: actor,
      status: "resolved",
      category: "other",
      details: "Private",
    });
    const request = {
      id: c.id,
      updatedSchedules: [{ id: c.schedules[0]!.id, localEndTime: "11:45" }],
    };
    const reviewed = await preview(request);
    expect(reviewed).toMatchObject({
      notifies: false,
      changes: [
        {
          kind: "move",
          label: "Oct 1, 10–11AM",
          time: { start: "10:00:00", end: "11:45:00" },
          shifts: [
            {
              date: cutoff,
              attendance: 1,
              openRequests: 0,
              coveredBy: ["Volunteer Test"],
            },
          ],
        },
      ],
    });
    expect(reviewed.activity).toHaveLength(2);
    expect(await rows(c.id)).toEqual([before]);
    await save(request);
    const [after] = await rows(c.id);
    expect(after).toEqual({ ...before, endAt: after!.endAt });
    expect(clock(after!.endAt)).toBe("11:45");
    expect(
      await db
        .select()
        .from(coverageRequest)
        .where(eq(coverageRequest.shiftId, shiftId)),
    ).toMatchObject([{ status: "resolved", version: 1 }]);
    expect(
      await db
        .select()
        .from(shiftAttendance)
        .where(eq(shiftAttendance.shiftId, shiftId)),
    ).toHaveLength(1);
  });
  it("requires re-review after a handoff changes even with the same shift and counts", async () => {
    const c = await create([single(cutoff)]);
    const shiftId = (await rows(c.id))[0]!.id;
    await db.insert(coverageRequest).values({
      shiftId,
      requestingVolunteerUserId: actor,
      status: "open",
      category: "other",
      details: "Private",
    });
    const submit = await prepare({
      id: c.id,
      revision: c.revision,
      endedSchedules: [{ id: c.schedules[0]!.id }],
    });
    await db
      .update(coverageRequest)
      .set({ version: 3 })
      .where(eq(coverageRequest.shiftId, shiftId));
    await expect(submit()).rejects.toThrow("Coverage or attendance changed");
    expect((await rows(c.id))[0]?.canceled).toBe(false);
    expect(
      (
        await db.query.coverageRequest.findFirst({
          where: eq(coverageRequest.shiftId, shiftId),
        })
      )?.status,
    ).toBe("open");
  });
  it("uses local days and exact instants, including started shifts and holidays spanning today", async () => {
    const now = setNow(cutoff, "10:00");
    const c = await create([
      single("2099-09-30", cutoff, "2099-10-02"),
      { ...single(cutoff), localStartTime: "10:01" },
    ]);
    const morning = c.schedules.find(
      (s) => s.rule.localStartTime === "10:00:00",
    )!;
    // The meeting that starts now stays, and so does anything through `after`.
    for (const after of [undefined, "2099-09-30", cutoff])
      expect(
        days(
          await preview({
            id: c.id,
            endedSchedules: [{ id: morning.id, after }],
          }),
          "cancel",
        ),
      ).toEqual(["2099-10-02"]);
    await editTerm({
      addedHolidays: [{ startsOn: startDate, endsOn: endDate }],
    });
    const data = await rows(c.id);
    for (const row of data)
      expect(row.canceled).toBe(Temporal.Instant.compare(row.startAt, now) > 0);
    await editTerm({
      deletedHolidays: (await terms.getTerm(termId)).holidays.map((h) => h.id),
    });
    expect(await rows(c.id)).toEqual(data);
  });

  it("keeps the days of an every-other-week schedule through a time change", async () => {
    const c = await create([
      { ...base, rule: { type: "weekly", weekday: "MO", interval: 2 } },
    ]);
    const before = await rows(c.id);
    // An off week.
    const timeAfter = Temporal.PlainDate.from(before[0]!.date)
      .add({ days: 7 })
      .toString();
    await save({
      id: c.id,
      updatedSchedules: [
        { id: c.schedules[0]!.id, localEndTime: "11:30", timeAfter },
      ],
    });
    const after = await rows(c.id);
    expect(after.map((s) => [s.id, s.date])).toEqual(
      before.map((s) => [s.id, s.date]),
    );
    expect(after[0]).toEqual(before[0]);
    expect(after[1]!.endAt.since(after[1]!.startAt).total("minutes")).toBe(90);
  });
  it("keeps separate identical additions distinct while rejecting a stale retry", async () => {
    const c = await create([single(cutoff)]);
    const input = {
      id: c.id,
      revision: c.revision,
      addedSchedules: [single(cutoff), single(cutoff)],
    };
    await save(input);
    await expect(save(input)).rejects.toThrow("Reload");
    // Without a revision, a retry would look like another addition.
    await expect(
      classes.previewClass(
        UpdateClass.parse({ id: c.id, addedSchedules: [single(cutoff)] }),
      ),
    ).rejects.toThrow("Reload");
    expect(new Set((await rows(c.id)).map((s) => s.scheduleId)).size).toBe(3);
  });
  it("uses wall time across DST and honors both holiday sources", async () => {
    setNow("2025-02-01", "10:00");
    await editTerm({
      startDate: "2025-02-01",
      endDate: "2025-03-31",
      addedHolidays: [{ startsOn: "2025-03-17", endsOn: "2025-03-17" }],
    });
    const c = await create([single("2025-03-04", "2025-03-11")]);
    const [old] = c.schedules;
    await save({
      id: c.id,
      updatedSchedules: [
        { id: old!.id, localStartTime: "11:00", localEndTime: "12:00" },
      ],
      addedSchedules: [
        {
          ...weekly("MO"),
          effectiveStart: "2025-03-03",
          holidays: [{ from: "2025-03-24", to: "2025-03-24" }],
        },
      ],
    });
    const starts = (await rows(c.id)).map((r) => [
      r.scheduleId === old!.id ? "moved" : "added",
      r.startAt.toString(),
    ]);
    expect(starts).toEqual([
      ["added", "2025-03-03T18:00:00Z"],
      ["moved", "2025-03-04T19:00:00Z"],
      ["added", "2025-03-10T17:00:00Z"],
      ["moved", "2025-03-11T18:00:00Z"],
      ["added", "2025-03-31T17:00:00Z"],
    ]);
  });
  // Vancouver stopped changing its clocks in 2026. A Postgres release from before
  // then still puts winter an hour behind.
  it("doesn't depend on the timezone data in Postgres", async () => {
    setNow("2027-01-04");
    await editTerm({ startDate: "2027-01-01", endDate: "2027-01-31" });
    const c = await create([single("2027-01-12", "2027-01-19")]);
    const id = c.schedules[0]!.id;
    await save({
      id: c.id,
      updatedSchedules: [
        { id, localEndTime: "11:30", timeAfter: "2027-01-12" },
      ],
    });
    expect(
      (await rows(c.id)).map((s) => [clock(s.startAt), clock(s.endAt)]),
    ).toEqual([
      ["10:00", "11:00"],
      ["10:00", "11:30"],
    ]);
    expect((await scheduleOf(c.id, id)).status).toMatchObject({
      next: { date: "2027-01-12", start: "10:00:00", end: "11:00:00" },
      later: { date: "2027-01-19", start: "10:00:00", end: "11:30:00" },
    });
  });
  it("rolls back partial materialization and allows a clean retry", async () => {
    const c = await create([single(cutoff, "2099-10-11")], false);
    const createShifts = shifts.createShifts.bind(shifts);
    vi.spyOn(shifts, "createShifts").mockImplementationOnce(async (...args) => {
      expect(await createShifts(...args)).toHaveLength(2);
      throw new Error("failed after insert");
    });
    await expect(classes.publishClass(c.id)).rejects.toThrow(
      "failed after insert",
    );
    expect(await rows(c.id)).toEqual([]);
    expect((await classes.getClass(c.id)).published).toBe(false);
    await classes.publishClass(c.id);
    expect(await rows(c.id)).toHaveLength(2);
  });
  it("migrates populated legacy rows without changing the original schedule", async () => {
    const migration = readFileSync(
      `${MigrationsFolder}/0015_effective_schedules.sql`,
      "utf8",
    );
    await db.transaction(async (tx) => {
      for (const table of ["course", "schedule", "term"]) {
        await tx.execute(
          sql.raw(`create temporary table "${table}" (id int) on commit drop`),
        );
        await tx.execute(sql.raw(`insert into "${table}" values (1)`));
      }
      await tx.execute(
        sql`create type pg_temp.coverage_status as enum ('open','withdrawn','resolved')`,
      );
      for (const statement of migration.split("--> statement-breakpoint"))
        await tx.execute(
          sql.raw(
            statement.replace(
              '"public"."coverage_status"',
              "pg_temp.coverage_status",
            ),
          ),
        );
      const labels = await tx.execute(
        sql`select enumlabel from pg_enum where enumtypid='pg_temp.coverage_status'::regtype order by enumsortorder`,
      );
      expect(labels.map((r) => r.enumlabel)).toEqual([
        "open",
        "withdrawn",
        "resolved",
        "cancelled",
      ]);
      const [row] = await tx.execute(
        sql`select s.id, s.ended_from, s.recurrence_anchor,cardinality(s.excluded_dates) as exclusions,c.revision as class_version,t.revision as term_version from schedule s,course c,term t`,
      );
      expect(row).toEqual({
        id: 1,
        ended_from: null,
        recurrence_anchor: null,
        exclusions: 0,
        class_version: 0,
        term_version: 0,
      });
    });
  });

  it("re-checks reviewed impacts if a cancellation raced the confirmation", async () => {
    const c = await create([single(cutoff, "2099-10-05")]);
    const request = UpdateClass.parse({
      id: c.id,
      revision: c.revision,
      updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime: "10:20" }],
    });
    const reviewed = await classes.previewClass(request);
    const [manual] = await rows(c.id);
    await shifts.cancelShift({
      shiftId: manual!.id,
      cancelReason: "Cancelled independently",
    });
    await expect(classes.updateClass({ ...request, reviewed })).rejects.toThrow(
      "review",
    );
    expect((await classes.getClass(c.id)).revision).toBe(c.revision);
    expect((await rows(c.id)).map((s) => s.canceled)).toEqual([true, false]);
    await classes.updateClass({
      ...request,
      reviewed: await classes.previewClass(request),
    });
    const window = await shifts.listWindow({
      courseId: c.id,
      cursor: "2099-10",
    });
    expect(window.shifts.filter((s) => !s.canceled)).toHaveLength(1);
    expect(window.shifts).toHaveLength(1);
    expect(
      (await rows(c.id)).find((s) => s.id === manual!.id)?.cancelReason,
    ).toBe("Cancelled independently");
  });
  it("asks again when the term becomes visible during the review", async () => {
    const c = await create([single(cutoff)]);
    const submit = await prepare({
      id: c.id,
      endedSchedules: [{ id: c.schedules[0]!.id }],
    });
    await terms.publishTerm(termId);
    await expect(submit()).rejects.toThrow("visibility changed");
    expect((await rows(c.id))[0]?.canceled).toBe(false);
  });
  it("refuses staff for a schedule the same save leaves without shifts", async () => {
    const c = await create([{ ...weekly("MO"), effectiveStart: cutoff }]);
    const id = c.schedules[0]!.id;
    // The editor was open since before the last shift to keep.
    setNow("2099-10-06");
    await expect(
      preview({
        id: c.id,
        endedSchedules: [{ id, after: "2099-10-05" }],
        updatedSchedules: [{ id, addedVolunteerUserIds: [actor] }],
      }),
    ).rejects.toThrow("has ended");
  });
  it("moves a shift later today but rejects a time that has passed", async () => {
    setNow(cutoff, "09:55");
    const c = await create([single(cutoff)]);
    const [before] = await rows(c.id);
    const change = (localStartTime: string) =>
      save({
        id: c.id,
        updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime }],
      });
    await expect(change("09:45")).rejects.toThrow("passed");
    await expect(change("09:55")).rejects.toThrow("passed");
    await change("10:30");
    const after = await rows(c.id);
    expect(after).toHaveLength(1);
    expect(after[0]).toEqual({ ...before, startAt: after[0]!.startAt });
    expect(clock(after[0]!.startAt)).toBe("10:30");
  });
  it("serializes a draft deletion before a competing publication without leaving orphan shifts", async () => {
    const draft = await create([single(cutoff)], false);
    const result = await interleave(
      sql`select id from schedule where course_id=${draft.id} for update`,
      () => classes.deleteClass(draft.id),
      () => classes.publishClass(draft.id),
    );
    expect(result.status).toBe("rejected");
    expect(await rows(draft.id)).toEqual([]);
  });
  it.each([true, false])(
    "serializes a term boundary edit with draft customization (term first = %s)",
    async (termFirst) => {
      const draft = await create([single(cutoff)], false);
      const changeTerm = () =>
        terms.updateTerm(
          UpdateTermInput.parse({
            id: termId,
            name: "Fall",
            endDate: "2099-09-15",
          }),
        );
      const changeClass = await prepare({
        id: draft.id,
        updatedSchedules: [
          { id: draft.schedules[0]!.id, effectiveStart: cutoff },
        ],
      });
      const result = termFirst
        ? await interleave(
            sql`lock table schedule in access exclusive mode`,
            changeTerm,
            changeClass,
          )
        : await interleave(
            sql`select id from schedule where course_id=${draft.id} for update`,
            changeClass,
            changeTerm,
          );
      expect(result.status).toBe("rejected");
      if (result.status === "rejected")
        expect(result.reason).toMatchObject({
          message: expect.stringContaining("before its start"),
        });
      await classes.publishClass(draft.id);
      expect(await rows(draft.id)).toHaveLength(termFirst ? 0 : 1);
    },
  );

  it.each([true, false])(
    "serializes manual cancellation against cancelling the rest (manual first = %s)",
    async (manualFirst) => {
      const c = await create([single(cutoff)]);
      const [old] = await rows(c.id);
      const cancel = () =>
        shifts.cancelShift({ shiftId: old!.id, cancelReason: "Manual" });
      const end = await prepare({
        id: c.id,
        endedSchedules: [{ id: c.schedules[0]!.id, reason: "Studio closed" }],
      });
      // The actor FK check pauses the first writer after it holds the shift.
      const other = await interleave(
        sql`select id from "user" where id=${actor} for update`,
        manualFirst ? cancel : end,
        manualFirst ? end : cancel,
      );
      expect(other.status).toBe(manualFirst ? "rejected" : "fulfilled");
      if (manualFirst)
        expect(other).toMatchObject({
          reason: {
            message: expect.stringContaining("no shifts left to cancel"),
          },
        });
      const all = await rows(c.id);
      expect(all).toHaveLength(1);
      expect(all.find((s) => s.id === old!.id)?.cancelReason).toBe(
        manualFirst ? "Manual" : "Studio closed",
      );
    },
  );

  it.each([true, false])(
    "orders assignment delivery and the end of a schedule (delivery first = %s)",
    async (deliveryFirst) => {
      const c = await create([
        {
          ...single(cutoff),
          effectiveStart: cutoff,
          volunteerUserIds: [actor],
        },
      ]);
      const id = c.schedules[0]!.id;
      let visible: boolean | undefined;
      const delivery = () =>
        db.transaction(async (tx) => {
          const { details } = await lockScheduleAssignmentForShare(
            tx,
            id,
            actor,
          );
          visible = Boolean(details);
        });
      const end = await prepare({ id: c.id, endedSchedules: [{ id }] });
      const other = deliveryFirst
        ? await interleave(
            sql`select id from schedule where id=${id} for update`,
            delivery,
            end,
          )
        : await interleave(
            sql`select id from shift where class_id=${c.id} for update`,
            end,
            delivery,
          );
      expect(other.status).toBe("fulfilled");
      expect(visible).toBe(deliveryFirst);
    },
  );

  it.each([
    { change: "cancellation", coverageFirst: true },
    { change: "cancellation", coverageFirst: false },
    { change: "new time", coverageFirst: true },
    { change: "new time", coverageFirst: false },
  ])(
    "serializes coverage acceptance and a $change under the shift lock (coverage first = $coverageFirst)",
    async ({ change, coverageFirst }) => {
      const moves = change === "new time";
      const coverer = randomUUID();
      await db.insert(user).values({
        id: coverer,
        role: "volunteer",
        name: "Cover",
        lastName: "Test",
        email: coverer + "@test.com",
        status: "active",
        emailVerified: true,
      });
      await db.insert(volunteer).values({ userId: coverer });
      try {
        const c = await create([
          { ...single(cutoff), volunteerUserIds: [actor] },
        ]);
        await terms.publishTerm(termId);
        const [old] = await rows(c.id);
        const coverage = container.cradle.coverageService;
        const request = await coverage.createCoverageRequest(actor, {
          shiftId: old!.id,
          category: "other",
          details: "Appointment",
        });
        const { startAt, endAt } = old!;
        const accept = () =>
          coverage.fulfillCoverageRequest(coverer, request, { startAt, endAt });
        const edit = await prepare({
          id: c.id,
          ...(moves
            ? {
                updatedSchedules: [
                  { id: old!.scheduleId, localStartTime: "09:00" },
                ],
              }
            : { endedSchedules: [{ id: old!.scheduleId }] }),
        });
        // Hold a row the winner needs after it has locked the shift, then start
        // its competitor on another connection.
        const result = await interleave(
          moves && !coverageFirst
            ? sql`select id from schedule where id=${old!.scheduleId} for update`
            : sql`select id from coverage_request where id=${request} for update`,
          coverageFirst ? accept : edit,
          coverageFirst ? edit : accept,
        );
        expect(result).toMatchObject({
          status: "rejected",
          reason: {
            message: expect.stringContaining(
              coverageFirst
                ? "Coverage or attendance changed"
                : moves
                  ? "moved to another time"
                  : "not open",
            ),
          },
        });
        expect(
          await db.query.coverageRequest.findFirst({
            where: eq(coverageRequest.id, request),
          }),
        ).toMatchObject({
          status: coverageFirst ? "resolved" : moves ? "open" : "cancelled",
          version: moves && !coverageFirst ? 1 : 2,
          coveredByVolunteerUserId: coverageFirst ? coverer : null,
        });
        const [after] = await rows(c.id);
        expect(after).toMatchObject({
          id: old!.id,
          canceled: !moves && !coverageFirst,
        });
        expect(clock(after!.startAt)).toBe(
          moves && !coverageFirst ? "09:00" : "10:00",
        );
      } finally {
        await db.delete(user).where(eq(user.id, coverer));
      }
    },
  );

  it("re-reads activity committed while waiting for a shift lock", async () => {
    const c = await create([single(cutoff)]);
    const [old] = await rows(c.id);
    // Pause an attendance writer at its volunteer FK while holding the shift.
    const checkIn = () =>
      db.transaction(async (tx) => {
        await tx
          .select()
          .from(shift)
          .where(eq(shift.id, old!.id))
          .for("no key update");
        await tx
          .insert(shiftAttendance)
          .values({ shiftId: old!.id, userId: actor, status: "present" });
      });
    const end = await prepare({
      id: c.id,
      endedSchedules: [{ id: old!.scheduleId }],
    });
    const result = await interleave(
      sql`select user_id from volunteer where user_id=${actor} for update`,
      checkIn,
      end,
    );
    expect(result).toMatchObject({
      status: "rejected",
      reason: { message: expect.stringContaining("attendance") },
    });
    expect(await rows(c.id)).toEqual([old]);
  });

  // Block a real statement inside the service transaction. The contender
  // must queue behind that backend before we release the first lock.
  async function interleave(
    block: ReturnType<typeof sql>,
    first: () => Promise<unknown>,
    second: () => Promise<unknown>,
  ) {
    const waitForBlock = async (pid: number) => {
      let waiter: number | undefined;
      await vi.waitFor(
        async () => {
          const [row] = await db.execute<{ pid: number }>(
            sql`select pid from pg_stat_activity where datname=current_database() and ${pid} = any(pg_blocking_pids(pid)) limit 1`,
          );
          waiter = row?.pid;
          expect(waiter).toBeDefined();
        },
        { timeout: 3000 },
      );
      return waiter!;
    };
    const { pending, other } = await db.transaction(async (tx) => {
      const [backend] = await tx.execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`,
      );
      await tx.execute(block);
      const pending = Promise.allSettled([first()]);
      const waiting = await waitForBlock(backend!.pid);
      const other = Promise.allSettled([second()]);
      await waitForBlock(waiting);
      return { pending, other };
    });
    const [a] = await pending,
      [b] = await other;
    if (a.status === "rejected") throw a.reason;
    return b;
  }
  it("serializes concurrent retries of a time change and re-reads the winner", async () => {
    const c = await create([single(cutoff)]);
    const submit = await prepare({
      id: c.id,
      revision: c.revision,
      updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime: "10:30" }],
    });
    const other = await interleave(
      sql`select id from shift where class_id=${c.id} for update`,
      submit,
      submit,
    );
    expect(other.status).toBe("rejected");
    if (other.status === "rejected")
      expect(other.reason).toMatchObject({
        message: expect.stringContaining("Reload"),
      });
    expect((await rows(c.id)).map((s) => clock(s.startAt))).toEqual(["10:30"]);
  });
  it.each([true, false])(
    "orders a term holiday and a time change (holiday first = %s)",
    async (holidayFirst) => {
      const c = await create([single(cutoff, "2099-10-05")]);
      const move = await prepare({
        id: c.id,
        updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime: "10:30" }],
      });
      const request = UpdateTermInput.parse({
        id: termId,
        name: "Fall",
        addedHolidays: [{ startsOn: cutoff, endsOn: cutoff }],
      });
      const reviewed = await terms.previewTerm(request);
      const holiday = () => terms.updateTerm({ ...request, reviewed });
      const other = await interleave(
        sql`select id from shift where class_id=${c.id} for update`,
        holidayFirst ? holiday : move,
        holidayFirst ? move : holiday,
      );
      // The holiday changes which shifts move. A move leaves the same shift on
      // the holiday, so that review still holds.
      if (holidayFirst)
        expect(other).toMatchObject({
          status: "rejected",
          reason: {
            message: expect.stringContaining("affected shifts changed"),
          },
        });
      else expect(other.status).toBe("fulfilled");
      expect(
        (await rows(c.id)).map((s) => [s.canceled, clock(s.startAt)]),
      ).toEqual([
        [true, holidayFirst ? "10:00" : "10:30"],
        [false, holidayFirst ? "10:00" : "10:30"],
      ]);
    },
  );
  it.each([true, false])(
    "orders publication and term holidays while the first transaction is blocked (publish first = %s)",
    async (publishFirst) => {
      const live = await create([single(cutoff)]);
      const draft = await create([single(cutoff)], false);
      const publish = () => classes.publishClass(draft.id);
      const request = UpdateTermInput.parse({
        id: termId,
        name: "Fall",
        addedHolidays: [{ startsOn: cutoff, endsOn: cutoff }],
      });
      const reviewed = await terms.previewTerm(request);
      const holiday = () => terms.updateTerm({ ...request, reviewed });
      const other = publishFirst
        ? await interleave(
            sql`select id from course where id=${draft.id} for update`,
            publish,
            holiday,
          )
        : await interleave(
            sql`select id from shift where class_id=${live.id} for update`,
            holiday,
            publish,
          );
      expect(other.status).toBe(publishFirst ? "rejected" : "fulfilled");
      if (publishFirst) {
        expect(other).toMatchObject({
          reason: {
            message: expect.stringContaining("affected shifts changed"),
          },
        });
        await editTerm(request);
      }
      expect((await rows(live.id))[0]?.canceled).toBe(true);
      expect((await rows(draft.id)).map((s) => s.canceled)).toEqual(
        publishFirst ? [true] : [],
      );
    },
  );
  it("serializes concurrent publication and blocks a racing cascade", async () => {
    const draft = await create([single(cutoff)], false);
    const publish = () => classes.publishClass(draft.id);
    const result = await interleave(
      sql`lock table shift in share mode`,
      publish,
      publish,
    );
    expect(result.status).toBe("fulfilled");
    expect(await rows(draft.id)).toHaveLength(1);
    const c = await create([single(cutoff)], false);
    const deletion = await interleave(
      sql`lock table shift in share mode`,
      () => classes.publishClass(c.id),
      () => terms.deleteTerm(termId),
    );
    expect(deletion.status).toBe("rejected");
    expect(await rows(c.id)).toHaveLength(1);
  });
});
