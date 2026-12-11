import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { AVAILABILITY_SLOTS } from "@/constants";
import {
  blackout,
  course,
  coursePreference,
  coverageRequest,
  shift,
  term,
  user,
  volunteer,
  volunteerToSchedule,
} from "@/server/db/schema";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";
import type { IClassService } from "@/server/services/entity/classService";
import type { CreateScheduleInput } from "@/models/api/schedule";
import type { AssignmentService } from "@/server/services/entity/assignmentService";
import { Temporal } from "@/lib/temporal";

vi.mock("server-only", () => ({}));
import { appRouter } from "@/server/api/root";

describe("assignment API", () => {
  let scope: ITestServiceScope;
  let service: AssignmentService;
  let classes: IClassService;
  let termId: string;
  let scheduleId: string;
  let classId: string;
  let alice: string;
  let bob: string;
  let grace: string;
  let nina: string;
  const users: string[] = [];
  const terms: string[] = [];
  const flags = { availability: false, overstaffing: false };

  async function person(
    name: string,
    availability: string | null,
    active = true,
  ) {
    const id = randomUUID();
    users.push(id);
    await scope.db.insert(user).values({
      id,
      name,
      lastName: "Tester",
      email: `${id}@example.test`,
      role: "volunteer",
      status: active ? "active" : "inactive",
      emailVerified: true,
    });
    await scope.db.insert(volunteer).values({
      userId: id,
      availability: availability ?? "0".repeat(AVAILABILITY_SLOTS),
    });
    return id;
  }
  async function makeSchedule(
    rule: CreateScheduleInput["rule"],
    ownerTerm = termId,
  ) {
    const id = await classes.createClass({
      termId: ownerTerm,
      name: `Class ${randomUUID()}`,
      category: "Online Exercise",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("10:00"),
          localEndTime: Temporal.PlainTime.from("11:00"),
          volunteerUserIds: [],
          instructorUserIds: [],
          preferredVolunteerCount: 1,
          rule,
        },
      ],
    });
    const cls = await classes.getClass(id);
    return { classId: id, scheduleId: cls.schedules[0]!.id };
  }
  function assign(
    id: string,
    assigned = true,
    overrides = flags,
    idOfSchedule = scheduleId,
    expectedRevision?: string,
  ) {
    return service.setAssigned({
      scheduleId: idOfSchedule,
      volunteerId: id,
      assigned,
      overrides,
      expectedRevision,
    });
  }

  beforeEach(async () => {
    scope = createTestScope();
    scope.mockSession.setAsAdmin();
    service = scope.resolve<AssignmentService>("assignmentService");
    classes = scope.resolve<IClassService>("classService");
    termId = randomUUID();
    terms.push(termId);
    await scope.db.insert(term).values({
      id: termId,
      name: "Assignment test",
      startDate: "2027-01-04",
      endDate: "2027-01-31",
      published: true,
    });
    ({ scheduleId, classId } = await makeSchedule({
      type: "weekly",
      weekday: "MO",
      interval: 1,
    }));
    alice = await person("Alice", "1".repeat(AVAILABILITY_SLOTS));
    bob = await person("Bob", "1".repeat(AVAILABILITY_SLOTS));
    grace = await person("Grace", null);
    nina = await person("Nina", "0".repeat(AVAILABILITY_SLOTS));
    await person("Inactive", "1".repeat(AVAILABILITY_SLOTS), false);
    await scope.db
      .insert(coursePreference)
      .values({ volunteerUserId: alice, courseId: classId });
  });
  afterEach(async () => {
    if (terms.length)
      await scope.db.delete(term).where(inArray(term.id, terms.splice(0)));
    if (users.length)
      await scope.db.delete(user).where(inArray(user.id, users.splice(0)));
    scope.dispose();
  });

  it("protects every procedure from unauthenticated users and volunteers", async () => {
    const caller = appRouter.createCaller(scope.container.cradle);
    for (const role of ["none", "volunteer", "instructor"] as const) {
      if (role === "none") scope.mockSession.setUnauthenticated();
      else if (role === "volunteer") scope.mockSession.setAsVolunteer();
      else scope.mockSession.setAsInstructor();
      await expect(caller.assignment.schedules({ termId })).rejects.toThrow();
      await expect(
        caller.assignment.candidates({ scheduleId }),
      ).rejects.toThrow();
      await expect(
        caller.assignment.setAssigned({
          scheduleId,
          volunteerId: alice,
          assigned: true,
        }),
      ).rejects.toThrow();
    }
  });

  it("returns real schedules and preferred candidates, with search and pagination", async () => {
    const caller = appRouter.createCaller(scope.container.cradle);
    const data = await caller.assignment.schedules({ termId });
    expect(data.schedules[0]).toMatchObject({
      id: scheduleId,
      scheduleId,
      preferredCount: 1,
      volunteerIds: [],
    });
    const page = await caller.assignment.candidates({ scheduleId, perPage: 1 });
    expect(page.data[0]).toMatchObject({
      volunteer: { id: alice },
      preferred: true,
      availability: "available",
    });
    expect(page).toMatchObject({
      availableCount: 2,
      unavailableCount: 2,
      nextCursor: 1,
    });
    const next = await caller.assignment.candidates({
      scheduleId,
      perPage: 1,
      cursor: page.nextCursor,
    });
    expect(next.data[0]?.volunteer.id).toBe(bob);
    const searched = await caller.assignment.candidates({
      scheduleId,
      search: "Grace",
    });
    expect(searched.data[0]).toMatchObject({
      volunteer: { id: grace },
      availability: "unavailable",
      requiresAvailabilityOverride: true,
    });
    const unavailable = await caller.assignment.candidates({
      scheduleId,
      includeUnavailable: true,
    });
    expect(unavailable.data).toHaveLength(4);
  });

  it("persists idempotent add/remove operations and returns assigned warnings", async () => {
    await scope.db
      .update(course)
      .set({ published: true })
      .where(eq(course.id, classId));
    await expect(assign(grace)).rejects.toThrow("stated availability");
    const added = await assign(grace, true, { ...flags, availability: true });
    expect(added).toMatchObject({
      changed: true,
      volunteerIds: [grace],
      assignedCount: 1,
    });
    expect((await assign(grace)).changed).toBe(false);
    const data = await service.schedules(termId);
    expect(data.assignedInfo[scheduleId]?.[0]?.availability).toBe(
      "unavailable",
    );
    expect(data.schedules[0]?.volunteerIds).toEqual([grace]);
    await scope.db
      .update(user)
      .set({ status: "inactive" })
      .where(eq(user.id, grace));
    expect(
      (await service.schedules(termId)).assignedInfo[scheduleId]?.[0]?.active,
    ).toBe(false);
    expect(
      (await assign(grace, false, flags, scheduleId, added.revision)).changed,
    ).toBe(true);
    expect((await assign(grace, false)).changed).toBe(false);
    expect(
      await scope.db
        .select()
        .from(volunteerToSchedule)
        .where(eq(volunteerToSchedule.scheduleId, scheduleId)),
    ).toHaveLength(0);
  });

  it("requires explicit overstaffing override and rejects inactive volunteers", async () => {
    await assign(alice);
    await expect(assign(bob)).rejects.toThrow("fully staffed");
    expect(
      (await assign(bob, true, { ...flags, overstaffing: true })).assignedCount,
    ).toBe(2);
    await scope.db
      .update(user)
      .set({ status: "inactive" })
      .where(eq(user.id, nina));
    await expect(
      assign(nina, true, { availability: true, overstaffing: true }),
    ).rejects.toThrow("not active");
  });

  it("blocks actual overlaps even with overrides, and reports term-average workload", async () => {
    await assign(alice);
    const other = await makeSchedule({
      type: "single",
      extraDates: ["2027-01-04"],
    });
    const candidates = await appRouter
      .createCaller(scope.container.cradle)
      .assignment.candidates({ scheduleId: other.scheduleId, search: "Alice" });
    expect(candidates.data[0]).toMatchObject({
      canAssign: false,
      conflict: { scheduleId },
      weeklyCount: 1,
      weeklyHours: 1,
    });
    await expect(
      assign(
        alice,
        true,
        { availability: true, overstaffing: true },
        other.scheduleId,
      ),
    ).rejects.toThrow("Overlaps");
  });

  it("allows same-weekday schedules on different dates and respects schedule blackouts", async () => {
    const first = await makeSchedule({
      type: "single",
      extraDates: ["2027-01-04"],
    });
    const second = await makeSchedule({
      type: "single",
      extraDates: ["2027-01-11"],
    });
    await assign(alice, true, flags, first.scheduleId);
    await assign(alice, true, flags, second.scheduleId);
    await scope.db.insert(blackout).values({
      scheduleId: first.scheduleId,
      startsOn: "2027-01-04",
      endsOn: "2027-01-04",
    });
    const sameDay = await makeSchedule({
      type: "single",
      extraDates: ["2027-01-04"],
    });
    await expect(
      assign(alice, true, flags, sameDay.scheduleId),
    ).resolves.toMatchObject({ changed: true });
  });

  it("detects overlaps across terms", async () => {
    await assign(alice);
    const otherTerm = randomUUID();
    terms.push(otherTerm);
    await scope.db.insert(term).values({
      id: otherTerm,
      name: "Overlapping term",
      startDate: "2027-01-04",
      endDate: "2027-01-31",
      published: true,
    });
    const other = await makeSchedule(
      { type: "weekly", weekday: "MO", interval: 1 },
      otherTerm,
    );
    await expect(assign(alice, true, flags, other.scheduleId)).rejects.toThrow(
      "Overlaps",
    );
  });

  it("rejects stale undo without removing another administrator's changes", async () => {
    const first = await assign(alice);
    await assign(bob, true, { ...flags, overstaffing: true });
    await expect(
      assign(alice, false, flags, scheduleId, first.revision),
    ).rejects.toThrow("roster changed");
    const result = await scope.db
      .select()
      .from(volunteerToSchedule)
      .where(eq(volunteerToSchedule.scheduleId, scheduleId));
    expect(result).toHaveLength(2);
  });

  it("uses the latest roster for concurrent assignments", async () => {
    const results = await Promise.allSettled([assign(alice), assign(bob)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await scope.db
        .select()
        .from(volunteerToSchedule)
        .where(eq(volunteerToSchedule.scheduleId, scheduleId)),
    ).toHaveLength(1);
  });

  it("accounts for coverage replacements and canceled occurrences", async () => {
    await assign(alice);
    const id = randomUUID();
    const startAt = Temporal.PlainDate.from("2027-01-04")
      .toZonedDateTime({ timeZone: "America/Vancouver", plainTime: "10:00" })
      .toInstant();
    await scope.db.insert(shift).values({
      id,
      scheduleId,
      courseId: classId,
      date: "2027-01-04",
      startAt,
      endAt: startAt.add({ hours: 1 }),
    });
    await scope.db.insert(coverageRequest).values({
      shiftId: id,
      category: "other",
      details: "Coverage test",
      requestingVolunteerUserId: alice,
      coveredByVolunteerUserId: bob,
      status: "resolved",
    });
    const other = await makeSchedule({
      type: "single",
      extraDates: ["2027-01-04"],
    });
    await expect(assign(bob, true, flags, other.scheduleId)).rejects.toThrow(
      "Overlaps",
    );
    await expect(
      assign(alice, true, flags, other.scheduleId),
    ).resolves.toMatchObject({ changed: true });
    await scope.db
      .update(shift)
      .set({ canceled: true })
      .where(eq(shift.id, id));
    await expect(
      assign(bob, true, { ...flags, overstaffing: true }, other.scheduleId),
    ).resolves.toMatchObject({ changed: true });
  });
});
