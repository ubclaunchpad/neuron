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
import type { Weekday } from "@/models/api/schedule";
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
  async function prepare(input: UpdateClassInput) {
    const request = UpdateClass.parse(input);
    const reviewed = await classes.previewClass(request);
    return () => classes.updateClass({ ...request, reviewed });
  }
  const save = async (input: UpdateClassInput) => (await prepare(input))();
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
      prepare({
        id: published.id,
        revision: published.revision,
        changeFrom: cutoff,
        addedSchedules: [early],
      }),
    ).rejects.toThrow(problem);

    const skipped = await create([
      { ...early, holidays: [{ from: "2099-10-04", to: "2099-10-04" }] },
    ]);
    const dates = (await rows(skipped.id)).map((row) => row.date);
    expect(dates).toContain("2099-09-27");
    expect(dates).not.toContain("2099-10-04");
    expect(dates).toContain("2099-10-11");
  });

  it("keeps the common shifts and attendance when shortening and extending a last day", async () => {
    const c = await create([{ ...weekly("MO"), effectiveEnd: "2099-10-19" }]);
    const id = c.schedules[0]!.id;
    const before = await rows(c.id);
    const kept = before.filter((s) => s.date <= "2099-10-12");
    await db
      .insert(shiftAttendance)
      .values({ shiftId: kept.at(-1)!.id, userId: actor, status: "present" });
    const change = async (end: string) => {
      const request = UpdateClass.parse({
        id: c.id,
        revision: (await classes.getClass(c.id)).revision,
        changeFrom: cutoff,
        updatedSchedules: [{ id, effectiveEnd: end }],
      });
      const reviewed = await classes.previewClass(request);
      await classes.updateClass({ ...request, reviewed });
      return reviewed;
    };
    const shorter = await change("2099-10-12");
    expect(shorter.cancel).toHaveLength(1);
    expect(shorter.create).toEqual([]);
    const longer = await change(endDate);
    expect(longer.cancel).toEqual([]);
    expect(longer.skipped).toHaveLength(1);
    expect(longer.create).toHaveLength(1);
    const after = await rows(c.id);
    expect(after.slice(0, kept.length)).toEqual(kept);
    expect(after.find((s) => s.id === before.at(-1)!.id)?.canceled).toBe(true);
    expect(new Set(after.map((s) => s.scheduleId))).toEqual(new Set([id]));
    expect(after.at(-1)?.date).toBe("2099-10-26");
  });

  it("keeps natural expiry consistent for lists, staffing, coverage, recipients and delivery", async () => {
    const c = await create([
      { ...single(startDate), effectiveEnd: cutoff, volunteerUserIds: [actor] },
      weekly("MO"),
    ]);
    const id = c.schedules.find((s) => s.rule.type === "single")!.id;
    const today = vi
      .spyOn(Temporal.Now, "plainDateISO")
      .mockReturnValue(Temporal.PlainDate.from(cutoff));
    expect(
      (await classes.getClass(c.id)).schedules.find((s) => s.id === id)?.window,
    ).toMatchObject({
      ended: false,
      label: "No upcoming meetings · September 1, 2099 – October 1, 2099",
    });
    expect(await getClassNotificationRecipients(db, c.id)).toHaveLength(1);
    today.mockReturnValue(Temporal.PlainDate.from("2099-10-02"));
    const detail = await classes.getClass(c.id);
    expect(detail.schedules.at(-1)).toMatchObject({
      id,
      window: { ended: true },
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
    await expect(
      save({
        id: c.id,
        updatedSchedules: [{ id, removedVolunteerUserIds: [actor] }],
      }),
    ).rejects.toThrow("ended");
    today.mockReturnValue(Temporal.PlainDate.from("2099-11-01"));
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
      expect((await classes.getClass(c.id)).schedules[0]?.window?.ended).toBe(
        false,
      );
      expect(await getClassNotificationRecipients(db, c.id)).toHaveLength(1);
      now.mockReturnValue(Temporal.Instant.from(after));
      expect((await classes.getClass(c.id)).schedules[0]?.window?.ended).toBe(
        true,
      );
      expect(await getClassNotificationRecipients(db, c.id)).toEqual([]);
    },
  );

  it("replaces a published schedule when its time zone changes, not its zone's name", async () => {
    const c = await create([weekly("MO")]);
    const before = await rows(c.id);
    const id = c.schedules[0]!.id;
    await save({
      id: c.id,
      revision: c.revision,
      changeFrom: cutoff,
      updatedSchedules: [{ id, tzid: "Canada/Pacific" }],
    });
    expect(await rows(c.id)).toEqual(before);

    await save({
      id: c.id,
      revision: (await classes.getClass(c.id)).revision,
      changeFrom: cutoff,
      updatedSchedules: [{ id, tzid: "Asia/Tokyo" }],
    });
    const after = await rows(c.id);
    const early = (row: { date: string }) => row.date < cutoff;
    expect(after.filter(early)).toEqual(before.filter(early));
    const moved = after.filter((row) => !early(row) && !row.canceled);
    expect(moved.map((row) => row.date)).toEqual(
      before.filter((row) => !early(row)).map((row) => row.date),
    );
    for (const row of moved)
      expect(row.startAt.toString()).toBe(`${row.date}T01:00:00Z`);
  });

  it("rejects a replacement with a new crossing holiday or an invalid inherited role during preview", async () => {
    const c = await create([
      { ...single(startDate, cutoff), volunteerUserIds: [actor] },
    ]);
    const id = c.schedules[0]!.id;
    const input = { id: c.id, revision: c.revision, changeFrom: cutoff };
    const change = { id, localEndTime: "11:45" };
    await expect(
      classes.previewClass(
        UpdateClass.parse({
          ...input,
          updatedSchedules: [
            { ...change, holidays: [{ from: startDate, to: cutoff }] },
          ],
        }),
      ),
    ).rejects.toThrow("separately");
    await db.update(user).set({ role: "admin" }).where(eq(user.id, actor));
    await expect(
      classes.previewClass(
        UpdateClass.parse({ ...input, updatedSchedules: [change] }),
      ),
    ).rejects.toThrow("Volunteer Test");
    const reviewed = await classes.previewClass(
      UpdateClass.parse({
        ...input,
        updatedSchedules: [{ ...change, removedVolunteerUserIds: [actor] }],
      }),
    );
    expect(reviewed.create[0]).toContain("10:00–11:45");
    expect((await rows(c.id)).every((s) => !s.canceled)).toBe(true);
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
  it("ends three schedules and adds two independently, with an inclusive cutoff and stable history", async () => {
    const c = await create([weekly("MO"), weekly("WE"), weekly("FR")]);
    const before = await rows(c.id);
    const request = UpdateClass.parse({
      id: c.id,
      revision: c.revision,
      changeFrom: cutoff,
      endedSchedules: c.schedules.map((s) => s.id).reverse(),
      addedSchedules: [weekly("TU"), weekly("TH")],
    });
    const impact = await classes.previewClass(request);
    expect(impact.cancel.map((label) => label.slice(0, 10)).sort()).toEqual(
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
    ).toEqual(impact.create.map((label) => label.slice(0, 10)).sort());
    expect(
      (await classes.getClass(c.id)).schedules.filter(
        (s) => s.endedFrom === cutoff,
      ),
    ).toHaveLength(3);
  });
  it("inherits staff, exceptions and the original end time through successive pending replacements", async () => {
    const dates = [cutoff, "2099-10-02", "2099-10-03", "2099-10-04"];
    const c = await create([
      {
        ...single(...dates),
        volunteerUserIds: [actor],
        holidays: [{ from: dates[2], to: dates[2] }],
      },
    ]);
    const [first, manual] = await rows(c.id);
    await shifts.cancelShift({ shiftId: manual!.id, cancelReason: "Personal" });
    const replace = async (time: string) => {
      const current = await classes.getClass(c.id);
      await save({
        id: c.id,
        revision: current.revision,
        changeFrom: cutoff,
        updatedSchedules: [
          {
            id: current.schedules.find((s) => !s.endedFrom)!.id,
            localStartTime: time,
          },
        ],
      });
    };
    await replace("10:15");
    await replace("09:30");
    const all = await rows(c.id);
    expect(all.find((s) => s.id === first!.id)?.canceled).toBe(true);
    expect(all.find((s) => s.id === manual!.id)?.cancelReason).toBe("Personal");
    const live = all.filter((s) => !s.canceled);
    expect(live.map((s) => s.date)).toEqual([cutoff, dates[3]]);
    expect(live[0]!.endAt.since(live[0]!.startAt).total("minutes")).toBe(90);
    const saved = await classes.getClass(c.id);
    const next = saved.schedules.find((s) => !s.endedFrom)!;
    expect(next.volunteers.map((v) => v.id)).toEqual([actor]);
    expect(next.holidays).toEqual(c.schedules[0]!.holidays);
    expect(getListClass(saved).schedules.map((s) => s.id)).toEqual([next.id]);
    expect(next.window?.dates).toEqual([cutoff, dates[3]]);
    expect(getListClass(saved).schedules[0]?.rule).toEqual({
      type: "single",
      extraDates: [cutoff, dates[3]],
    });
    expect(next.rule).toMatchObject({
      type: "single",
      extraDates: [cutoff, dates[2], dates[3]],
    });
    expect(
      (await classes.getClassesForRequest({ term: termId })).classes,
    ).toEqual([getListClass(saved)]);
    const original = c.schedules[0]!.id;
    const delivery = await db.transaction((tx) =>
      lockScheduleAssignmentForShare(tx, original, actor),
    );
    expect(delivery.details).toBeUndefined();
    await expect(
      save({
        id: c.id,
        revision: saved.revision,
        updatedSchedules: [{ id: original, preferredVolunteerCount: 5 }],
      }),
    ).rejects.toThrow("ended");
    await save({
      id: c.id,
      revision: saved.revision,
      changeFrom: cutoff,
      endedSchedules: [next.id],
    });
    expect((await rows(c.id)).every((s) => s.canceled)).toBe(true);
    expect((await classes.getClass(c.id)).schedules).toHaveLength(3);
    await expect(classes.deleteClass(c.id)).rejects.toThrow("history");
    await expect(terms.deleteTerm(termId)).rejects.toThrow("published");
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
      save({
        id: a.id,
        revision: 1,
        changeFrom: cutoff,
        endedSchedules: [foreign],
      }),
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
  it.each(["ending", "replacement", "holiday", "term"] as const)(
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
          category: "other",
          details: "Current",
        },
      ]);
      const request = UpdateClass.parse({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
        endedSchedules: action === "ending" ? [id] : [],
        updatedSchedules:
          action === "holiday"
            ? [{ id, holidays: [{ from: cutoff, to: cutoff }] }]
            : action === "replacement"
              ? [{ id, localStartTime: "09:00" }]
              : [],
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
      expect(reviewed.cancel[0]).toContain("attendance");
      expect(reviewed.cancel[0]).toContain(
        action === "term" ? "filled coverage" : "open coverage",
      );
      expect(reviewed.activity).toHaveLength(2);
      expect((await rows(c.id))[0]!.canceled).toBe(false);
      if (action === "term") await terms.updateTerm({ ...holiday, reviewed });
      else await classes.updateClass({ ...request, reviewed });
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
      expect(window.shifts).toHaveLength(action === "replacement" ? 1 : 0);
      expect(window.shifts.some((s) => s.id === shiftId)).toBe(false);
    },
  );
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
      changeFrom: cutoff,
      endedSchedules: [c.schedules[0]!.id],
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
    const today = Temporal.PlainDate.from(cutoff);
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(today);
    const now = today
      .toZonedDateTime({ timeZone: NEURON_TIMEZONE, plainTime: "10:00" })
      .toInstant();
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(now);
    const c = await create([
      single("2099-09-30", cutoff, "2099-10-02"),
      { ...single(cutoff), localStartTime: "10:01" },
    ]);
    const morning = c.schedules.find(
      (s) => s.rule.localStartTime === "10:00:00",
    )!;
    await expect(
      save({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
        endedSchedules: [morning.id],
      }),
    ).rejects.toThrow("started");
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

  it("preserves the phase of every-other-week rules through a time change", async () => {
    const c = await create([
      { ...base, rule: { type: "weekly", weekday: "MO", interval: 2 } },
    ]);
    const before = await rows(c.id);
    const changeFrom = Temporal.PlainDate.from(before[0]!.date)
      .add({ days: 1 })
      .toString();
    await save({
      id: c.id,
      revision: c.revision,
      changeFrom,
      updatedSchedules: [{ id: c.schedules[0]!.id, localEndTime: "11:30" }],
    });
    const live = (await rows(c.id)).filter((r) => !r.canceled);
    expect(live.map((s) => s.date)).toEqual(before.map((s) => s.date));
    expect(live[0]).toEqual(before[0]);
    expect(live[1]!.endAt.since(live[1]!.startAt).total("minutes")).toBe(90);
  });
  it("keeps separate identical additions distinct while rejecting a stale retry", async () => {
    const c = await create([single(cutoff)]);
    const input = {
      id: c.id,
      revision: c.revision,
      changeFrom: cutoff,
      addedSchedules: [single(cutoff), single(cutoff)],
    };
    await save(input);
    await expect(save(input)).rejects.toThrow("Reload");
    expect(new Set((await rows(c.id)).map((s) => s.scheduleId)).size).toBe(3);
  });
  it("uses the new rule's wall time across DST and honors both holiday sources", async () => {
    const today = Temporal.PlainDate.from("2025-02-01");
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(today);
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.from("2025-02-01T18:00:00Z"),
    );
    await editTerm({
      startDate: "2025-02-01",
      endDate: "2025-03-31",
      addedHolidays: [{ startsOn: "2025-03-17", endsOn: "2025-03-17" }],
    });
    const c = await create([
      { ...weekly("TU"), holidays: [{ from: "2025-03-24", to: "2025-03-24" }] },
    ]);
    await save({
      id: c.id,
      revision: c.revision,
      changeFrom: "2025-03-03",
      updatedSchedules: [{ id: c.schedules[0]!.id, rule: weekly("MO").rule }],
    });
    expect(
      (await rows(c.id))
        .filter((r) => !r.canceled && r.date >= "2025-03-03")
        .map((r) => r.startAt.toString()),
    ).toEqual([
      "2025-03-03T18:00:00Z",
      "2025-03-10T17:00:00Z",
      "2025-03-31T17:00:00Z",
    ]);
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
      changeFrom: cutoff,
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
  it("directs admins to add a schedule when extending a naturally expired one", async () => {
    const c = await create([
      { ...single(startDate, cutoff), effectiveEnd: "2099-09-30" },
    ]);
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(
      Temporal.PlainDate.from(cutoff),
    );
    const edit = UpdateClass.parse({
      id: c.id,
      revision: c.revision,
      changeFrom: cutoff,
      updatedSchedules: [{ id: c.schedules[0]!.id, effectiveEnd: cutoff }],
    });
    await expect(classes.previewClass(edit)).rejects.toThrow("add a new one");
    await expect(classes.updateClass(edit)).rejects.toThrow("add a new one");
    expect((await rows(c.id)).map((s) => s.date)).toEqual([startDate]);
  });

  it("supports a later shift today but rejects a start in the past", async () => {
    const today = Temporal.PlainDate.from(cutoff);
    vi.spyOn(Temporal.Now, "plainDateISO").mockReturnValue(today);
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      today
        .toZonedDateTime({ timeZone: NEURON_TIMEZONE, plainTime: "09:55" })
        .toInstant(),
    );
    const c = await create([single(cutoff)]);
    const change = (localStartTime: string) =>
      save({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
        updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime }],
      });
    await expect(change("09:45")).rejects.toThrow("passed");
    await expect(change("09:55")).rejects.toThrow("passed");
    await change("10:30");
    expect((await rows(c.id)).map((s) => s.canceled).sort()).toEqual([
      false,
      true,
    ]);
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
    "serializes manual cancellation against replacement (manual first = %s)",
    async (manualFirst) => {
      const c = await create([single(cutoff)]);
      const [old] = await rows(c.id);
      const cancel = () =>
        shifts.cancelShift({ shiftId: old!.id, cancelReason: "Manual" });
      const replace = await prepare({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
        updatedSchedules: [{ id: c.schedules[0]!.id, localStartTime: "10:15" }],
      });
      // The actor FK check pauses the first writer after it holds the shift.
      const other = await interleave(
        sql`select id from "user" where id=${actor} for update`,
        manualFirst ? cancel : replace,
        manualFirst ? replace : cancel,
      );
      expect(other.status).toBe(manualFirst ? "rejected" : "fulfilled");
      if (manualFirst)
        expect(other).toMatchObject({
          reason: {
            message: expect.stringContaining("affected shifts changed"),
          },
        });
      const all = await rows(c.id);
      expect(all.filter((s) => !s.canceled)).toHaveLength(manualFirst ? 0 : 1);
      expect(all.find((s) => s.id === old!.id)?.cancelReason).toBe(
        manualFirst ? "Manual" : "The class schedule has changed.",
      );
    },
  );

  it.each([true, false])(
    "orders assignment delivery and an edit of the pending version (delivery first = %s)",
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
      const replace = await prepare({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
        updatedSchedules: [{ id, localStartTime: "10:15" }],
      });
      const other = deliveryFirst
        ? await interleave(
            sql`select id from schedule where id=${id} for update`,
            delivery,
            replace,
          )
        : await interleave(
            sql`select id from shift where class_id=${c.id} for update`,
            replace,
            delivery,
          );
      expect(other.status).toBe("fulfilled");
      expect(visible).toBe(deliveryFirst);
    },
  );

  it.each([true, false])(
    "serializes coverage acceptance and replacement under the shift lock (coverage first = %s)",
    async (coverageFirst) => {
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
        const accept = () => coverage.fulfillCoverageRequest(coverer, request);
        const replace = await prepare({
          id: c.id,
          revision: c.revision,
          changeFrom: cutoff,
          updatedSchedules: [{ id: old!.scheduleId, localStartTime: "09:30" }],
        });
        // Hold the request row so the winner has already locked the shift
        // before starting its competitor on another connection.
        const result = await interleave(
          sql`select id from coverage_request where id=${request} for update`,
          coverageFirst ? accept : replace,
          coverageFirst ? replace : accept,
        );
        expect(result).toMatchObject({
          status: "rejected",
          reason: {
            message: expect.stringContaining(
              coverageFirst ? "Coverage or attendance changed" : "not open",
            ),
          },
        });
        expect(
          await db.query.coverageRequest.findFirst({
            where: eq(coverageRequest.id, request),
          }),
        ).toMatchObject({
          status: coverageFirst ? "resolved" : "cancelled",
          version: 2,
          coveredByVolunteerUserId: coverageFirst ? coverer : null,
        });
        expect((await rows(c.id)).find((s) => s.id === old!.id)?.canceled).toBe(
          !coverageFirst,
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
      revision: c.revision,
      changeFrom: cutoff,
      endedSchedules: [old!.scheduleId],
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
  it("serializes concurrent replacement retries and re-reads the winning version", async () => {
    const c = await create([single(cutoff)]);
    const submit = await prepare({
      id: c.id,
      revision: c.revision,
      changeFrom: cutoff,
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
    expect((await rows(c.id)).map((s) => s.canceled).sort()).toEqual([
      false,
      true,
    ]);
  });
  it.each([true, false])(
    "requires a fresh review when a term holiday races a replacement (holiday first = %s)",
    async (holidayFirst) => {
      const c = await create([single(cutoff)]);
      const replace = await prepare({
        id: c.id,
        revision: c.revision,
        changeFrom: cutoff,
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
        holidayFirst ? holiday : replace,
        holidayFirst ? replace : holiday,
      );
      expect(other).toMatchObject({
        status: "rejected",
        reason: { message: expect.stringContaining("affected shifts changed") },
      });
      expect((await rows(c.id)).filter((s) => !s.canceled)).toHaveLength(
        holidayFirst ? 0 : 1,
      );
      expect((await terms.getTerm(termId)).holidays).toHaveLength(
        holidayFirst ? 1 : 0,
      );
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
