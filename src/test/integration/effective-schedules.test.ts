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
  const save = (input: UpdateClassInput) =>
    classes.updateClass(UpdateClass.parse(input));
  const editTerm = async (input: Partial<UpdateTermInput>) => {
    const request = UpdateTermInput.parse({
      id: termId,
      name: "Fall",
      ...input,
    });
    return terms.updateTerm(request);
  };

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
  it("rolls back partial materialization and allows a clean retry", async () => {
    const c = await create([single(cutoff, "2099-10-11")], false);
    const createShift = shifts.createShift.bind(shifts);
    vi.spyOn(shifts, "createShift")
      .mockImplementationOnce(createShift)
      .mockRejectedValueOnce(new Error("second insert failed"));
    await expect(classes.publishClass(c.id)).rejects.toThrow(
      "second insert failed",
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
      const changeClass = () =>
        save({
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
