import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { randomUUID } from "crypto";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import {
  coverageRequest,
  schedule,
  shift,
  user,
  volunteer,
  term,
  course,
} from "@/server/db/schema";
import { appRouter } from "@/server/api/root";
import { eq, inArray } from "drizzle-orm";
import type { IShiftService } from "@/server/services/entity/shiftService";
import type { IClassService } from "@/server/services/entity/classService";
import type { ITermService } from "@/server/services/entity/termService";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

describe("ShiftService", () => {
  let scope: ITestServiceScope;
  let termService: ITermService;
  let classService: IClassService;
  let shiftService: IShiftService;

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
    shiftService = scope.resolve<IShiftService>("shiftService");
  });

  async function addUser(role: "volunteer" | "instructor" | "admin") {
    const id = randomUUID();
    await scope.db.insert(user).values({
      id,
      name: "Vol",
      lastName: "One",
      email: `${id}@test.com`,
      role,
      status: "active",
      emailVerified: true,
    });
    createdUserIds.push(id);
    if (role === "volunteer")
      await scope.db.insert(volunteer).values({ userId: id });
    return id;
  }

  beforeEach(async () => {
    volunteerId = await addUser("volunteer");
    instructorId = await addUser("instructor");
  });

  afterEach(async () => {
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

  function slot(volunteerUserIds: string[], date = "2026-07-15", hour = 10) {
    const localStartTime = Temporal.PlainTime.from({ hour });
    return {
      localStartTime,
      localEndTime: localStartTime.add({ hours: 1 }),
      volunteerUserIds,
      preferredVolunteerCount: 1,
      instructorUserIds: [instructorId],
      rule: { type: "single" as const, extraDates: [date] },
    };
  }

  async function createClass(
    termId: string,
    schedules: ReturnType<typeof slot>[],
  ) {
    const classId = await classService.createClass({
      termId,
      name: `Test Class ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules,
    });
    createdClassIds.push(classId);
    return classId;
  }

  async function publish(classId: string) {
    await classService.publishClass(classId);
    const [first] = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId))
      .orderBy(shift.startAt);
    return first!;
  }

  async function createPublishedClassInTerm(opts?: {
    publishTerm?: boolean;
    volunteers?: string[];
  }) {
    const termId = await termService.createTerm({
      name: `Test Term ${randomUUID()}`,
      startDate: "2026-06-01",
      endDate: "2026-08-31",
      holidays: [],
    });
    createdTermIds.push(termId);
    if (opts?.publishTerm) await termService.publishTerm(termId);
    const classId = await createClass(termId, [
      slot(opts?.volunteers ?? [volunteerId]),
    ]);
    const { id: shiftId } = await publish(classId);
    return { termId, classId, shiftId };
  }

  async function addCoverage(
    shiftId: string,
    coveredByVolunteerUserId?: string,
    requestingVolunteerUserId = volunteerId,
  ) {
    const [request] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId,
        requestingVolunteerUserId,
        coveredByVolunteerUserId,
        status: coveredByVolunteerUserId ? "resolved" : "open",
        category: "conflict",
        details: "Need cover",
      })
      .returning();
    return request!.id;
  }

  // Legacy data can contain shifts created before a class was published.
  async function markDraft(classId: string) {
    await scope.db
      .update(course)
      .set({ published: false })
      .where(eq(course.id, classId));
  }

  it("keeps draft and hidden classes and historical assignments in the editor", async () => {
    const { classId, termId, shiftId } = await createPublishedClassInTerm({
      publishTerm: true,
    });
    const hidden = await createPublishedClassInTerm();
    const draftId = await createClass(termId, [
      slot([volunteerId], "2026-07-17", 13),
    ]);
    await scope.db
      .update(schedule)
      .set({ endedFrom: "2026-07-16" })
      .where(eq(schedule.courseId, classId));

    const caller = appRouter.createCaller(scope.container.cradle);
    const list = async () =>
      (await caller.class.list({ term: termId })).classes.map((c) => c.id);
    const options = async () =>
      (await caller.class.forSelect()).map((c) => c.id);
    expect(await list()).toContain(draftId);
    expect(await options()).toEqual(
      expect.arrayContaining([classId, draftId, hidden.classId]),
    );
    for (const id of [draftId, hidden.classId]) {
      expect((await caller.class.byId({ classId: id })).id).toBe(id);
    }
    expect((await caller.class.byId({ classId })).schedules).toMatchObject([
      {
        ended: true,
        until: undefined,
        volunteers: [{ id: volunteerId, email: expect.any(String) }],
      },
    ]);

    for (const login of [
      () => scope.mockSession.setAsInstructor({ id: instructorId }),
      () => scope.mockSession.setAsVolunteer({ id: volunteerId }),
    ]) {
      login();
      expect(await list()).toEqual([classId]);
      const ids = await options();
      expect(ids).toContain(classId);
      expect(ids).not.toContain(draftId);
      expect(ids).not.toContain(hidden.classId);
      await expect(
        caller.class.list({ term: hidden.termId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      for (const id of [draftId, hidden.classId, randomUUID()]) {
        await expect(caller.class.byId({ classId: id })).rejects.toMatchObject({
          code: "NOT_FOUND",
          message: `Could not find Class with id ${id}`,
        });
      }
      const detail = await caller.class.byId({ classId });
      expect(detail.schedules).toMatchObject([
        {
          volunteers: undefined,
          instructors: [{ id: instructorId, email: expect.any(String) }],
        },
      ]);
      expect(JSON.stringify(detail)).not.toContain(volunteerId);
      expect((await caller.shift.byId({ shiftId })).volunteers).toMatchObject([
        { id: volunteerId, email: expect.any(String) },
      ]);
    }

    // Volunteer cannot star draft, hidden-term, or nonexistent classes
    scope.mockSession.setAsVolunteer({ id: volunteerId });
    for (const id of [draftId, hidden.classId, randomUUID()]) {
      await expect(
        caller.volunteer.setClassPreference({ classId: id, preferred: true }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: `Could not find Class with id ${id}`,
      });
    }
  }, 20000);

  it("exposes shift and coverage contacts only to the effective roster after handoff", async () => {
    const subId = await addUser("volunteer");
    const otherInstructor = await addUser("instructor");
    const colleague = await addUser("volunteer");
    const { shiftId } = await createPublishedClassInTerm({
      publishTerm: true,
      volunteers: [volunteerId, colleague],
    });
    const caller = appRouter.createCaller(scope.container.cradle);
    const colleagueContact = expect.objectContaining({
      id: colleague,
      email: `${colleague}@test.com`,
    });

    // Unrelated instructor sees redacted (undefined) shift roster
    scope.mockSession.setAsInstructor({ id: otherInstructor });
    expect((await caller.shift.byId({ shiftId })).volunteers).toBeUndefined();

    // Assigned volunteer sees co-volunteer contact info
    scope.mockSession.setAsVolunteer({ id: volunteerId });
    expect((await caller.shift.byId({ shiftId })).volunteers).toContainEqual(
      colleagueContact,
    );
    const requestId = await addCoverage(shiftId);
    const volunteerEmail = `${volunteerId}@test.com`;
    async function coverageViews() {
      const detail = await caller.coverage.byId({
        coverageRequestId: requestId,
      });
      const row = (await caller.coverage.list({})).data.find(
        (r) => r.id === requestId,
      );
      expect(row).toBeDefined();
      return [detail, row!];
    }
    scope.mockSession.setAsVolunteer({ id: subId });
    expect((await caller.shift.byId({ shiftId })).volunteers).toBeUndefined();
    for (const view of await coverageViews()) {
      expect(view.shift.volunteers).toBeUndefined();
      expect(view.requestingVolunteer).toMatchObject({
        id: volunteerId,
        name: "Vol",
        lastName: "One",
      });
      expect(view.requestingVolunteer.email).toBeUndefined();
      expect(JSON.stringify(view)).not.toContain(colleague);
      expect(JSON.stringify(view)).not.toContain(volunteerEmail);
    }

    // Complete handoff: substitute sees effective roster and requester contact in both shift and coverage endpoints
    await scope.db
      .update(coverageRequest)
      .set({ coveredByVolunteerUserId: subId, status: "resolved" })
      .where(eq(coverageRequest.id, requestId));

    expect((await caller.shift.byId({ shiftId })).volunteers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: subId,
          coveringFor: expect.objectContaining({ id: volunteerId }),
        }),
        colleagueContact,
      ]),
    );
    for (const view of await coverageViews()) {
      expect(view.requestingVolunteer.email).toBe(volunteerEmail);
      expect(view.shift.volunteers).toContainEqual(colleagueContact);
    }

    // Replaced volunteer loses shift roster in both shift and coverage, while keeping own handoff context & coverer contact
    scope.mockSession.setAsVolunteer({ id: volunteerId });
    const replacedShift = await caller.shift.byId({ shiftId });
    expect(replacedShift.volunteers).toBeUndefined();
    expect(replacedShift).toMatchObject({
      coverageRequest: { coveredByVolunteer: { id: subId } },
    });
    expect(JSON.stringify(replacedShift)).not.toContain(colleague);

    for (const view of await coverageViews()) {
      expect(view.shift.volunteers).toBeUndefined();
      expect(view.coveringVolunteer).toMatchObject({
        id: subId,
        email: `${subId}@test.com`,
      });
      expect(JSON.stringify(view)).not.toContain(colleague);
    }
  }, 20000);

  it("returns an empty roster to authorized viewers of an unstaffed shift", async () => {
    scope.mockSession.setAsAdmin({ id: await addUser("admin") });
    const { shiftId } = await createPublishedClassInTerm({
      publishTerm: true,
      volunteers: [],
    });
    const caller = appRouter.createCaller(scope.container.cradle);
    expect((await caller.shift.byId({ shiftId })).volunteers).toEqual([]);
    scope.mockSession.setAsInstructor({ id: instructorId });
    expect((await caller.shift.byId({ shiftId })).volunteers).toEqual([]);
  });

  it("hides legacy draft shifts and rejects hidden-term coverage links and mutations", async () => {
    const adminId = await addUser("admin");
    const subId = await addUser("volunteer");
    const unrelatedId = await addUser("volunteer");
    const caller = appRouter.createCaller(scope.container.cradle);
    const { classId, shiftId: draftShiftId } = await createPublishedClassInTerm(
      { publishTerm: true },
    );
    await markDraft(classId);
    const draftRequestId = await addCoverage(draftShiftId);

    // Admin sees the legacy draft shift and coverage, except when requesting publishedOnly
    scope.mockSession.setAsAdmin({ id: adminId });
    expect((await caller.shift.byId({ shiftId: draftShiftId })).id).toBe(
      draftShiftId,
    );
    expect(
      (await caller.coverage.byId({ coverageRequestId: draftRequestId })).id,
    ).toBe(draftRequestId);
    expect((await caller.coverage.list({})).data.map((r) => r.id)).toContain(
      draftRequestId,
    );
    expect(
      (await caller.coverage.list({ publishedOnly: true })).data.map(
        (r) => r.id,
      ),
    ).not.toContain(draftRequestId);
    expect(
      (await caller.shift.list({ date: "2026-07-15" })).shifts.map((s) => s.id),
    ).toContain(draftShiftId);
    expect(
      (
        await caller.shift.list({ date: "2026-07-15", publishedOnly: true })
      ).shifts.map((s) => s.id),
    ).not.toContain(draftShiftId);

    // Non-editors (assigned instructor, assigned volunteer, unrelated volunteer) cannot see legacy draft shifts or coverage
    for (const login of [
      () => scope.mockSession.setAsInstructor({ id: instructorId }),
      () => scope.mockSession.setAsVolunteer({ id: volunteerId }),
      () => scope.mockSession.setAsVolunteer({ id: unrelatedId }),
    ]) {
      login();
      expect(
        (await caller.shift.list({ cursor: "2026-07" })).shifts.map(
          (s) => s.id,
        ),
      ).not.toContain(draftShiftId);
      await expect(
        caller.shift.byId({ shiftId: draftShiftId }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: `Shift with id ${draftShiftId} was not found`,
      });
    }

    for (const volId of [volunteerId, unrelatedId]) {
      scope.mockSession.setAsVolunteer({ id: volId });
      expect(
        (await caller.coverage.list({})).data.map((r) => r.id),
      ).not.toContain(draftRequestId);
      await expect(
        caller.coverage.byId({ coverageRequestId: draftRequestId }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Unable to find coverage request",
      });
    }

    // 2. Hidden-term coverage direct links return the same BAD_REQUEST as a nonexistent ID (never an internal error)
    scope.mockSession.setAsAdmin({ id: adminId });
    const hidden = await createPublishedClassInTerm({ publishTerm: false });
    const hiddenRequestId = await addCoverage(hidden.shiftId, subId);
    // Admin can still open hidden-term coverage direct links
    expect(
      (await caller.coverage.byId({ coverageRequestId: hiddenRequestId })).id,
    ).toBe(hiddenRequestId);

    // Unrelated volunteer, requester, and substitute all get identical BAD_REQUEST to a missing ID
    for (const volId of [unrelatedId, volunteerId, subId]) {
      scope.mockSession.setAsVolunteer({ id: volId });
      for (const reqId of [hiddenRequestId, randomUUID()]) {
        await expect(
          caller.coverage.byId({ coverageRequestId: reqId }),
        ).rejects.toMatchObject({
          code: "BAD_REQUEST",
          message: "Unable to find coverage request",
        });
      }
    }

    // 3. Direct mutations against legacy-draft and hidden-term shifts fail with NOT_FOUND
    //    Also test unassignCoverage with a request actually covered by subId on the draft shift.
    const draftCoveredId = await addCoverage(draftShiftId, subId, unrelatedId);
    const coverageService = scope.container.cradle.coverageService;
    for (const target of [
      {
        shiftId: draftShiftId,
        requestId: draftRequestId,
        coveredRequestId: draftCoveredId,
      },
      {
        shiftId: hidden.shiftId,
        requestId: hiddenRequestId,
        coveredRequestId: hiddenRequestId,
      },
    ]) {
      scope.mockSession.setAsVolunteer({ id: volunteerId });
      await expect(
        caller.shift.checkIn({ shiftId: target.shiftId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        caller.coverage.requestCoverage({
          shiftId: target.shiftId,
          category: "conflict",
          details: "Attempt on hidden/draft shift",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        caller.coverage.cancelCoverageRequest({
          coverageRequestId: target.requestId,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });

      scope.mockSession.setAsVolunteer({ id: subId });
      await expect(
        caller.coverage.fillCoverageRequest({
          coverageRequestId: target.requestId,
          startAt: Temporal.Now.instant(),
          endAt: Temporal.Now.instant(),
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        coverageService.unassignCoverage(subId, target.coveredRequestId),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }

    // 4. Attendance alerts exclude legacy draft shifts even for admins
    scope.mockSession.setAsAdmin({ id: adminId });
    const draftAlerts = await shiftService.listAttendanceAlerts(
      Temporal.Instant.from("2026-07-15T17:30:00Z"),
      "2026-07-15",
    );
    expect(draftAlerts.map((a) => a.shiftId)).not.toContain(draftShiftId);
  }, 25000);

  it("ignores overlapping draft shifts for coverage eligibility and fulfillment", async () => {
    const caller = appRouter.createCaller(scope.container.cradle);
    const subId = await addUser("volunteer");
    const futureDate = Temporal.Now.plainDateISO(NEURON_TIMEZONE).add({
      days: 14,
    });
    const futureDateStr = futureDate.toString();
    const futureTermId = await termService.createTerm({
      name: `Future Term ${randomUUID()}`,
      startDate: futureDate.subtract({ days: 7 }).toString(),
      endDate: futureDate.add({ days: 30 }).toString(),
      holidays: [],
    });
    createdTermIds.push(futureTermId);
    await termService.publishTerm(futureTermId);

    const draftId = await createClass(futureTermId, [
      slot([subId], futureDateStr),
    ]);
    await publish(draftId);
    await markDraft(draftId);
    const futurePublishedClassId = await createClass(futureTermId, [
      slot([volunteerId], futureDateStr),
      slot([subId], futureDateStr, 14),
    ]);
    const { id, startAt, endAt } = await publish(futurePublishedClassId);
    const requestId = await addCoverage(id);

    // Eligible coverage notification query also ignores overlapping legacy-draft shifts
    const eligibleIds = await getEligibleCoverageVolunteerIds(scope.db, {
      classId: futurePublishedClassId,
      shiftStartAt: startAt,
      shiftEndAt: endAt,
      excludeUserId: volunteerId,
    });
    expect(eligibleIds).toContain(subId);

    scope.mockSession.setAsVolunteer({ id: subId });
    const futureDetail = await caller.coverage.byId({
      coverageRequestId: requestId,
    });
    expect(futureDetail.hasScheduleConflict).toBe(false);
    await expect(
      caller.coverage.fillCoverageRequest({
        coverageRequestId: requestId,
        startAt,
        endAt,
      }),
    ).resolves.toBeUndefined();
  });

  describe("term published visibility", () => {
    it("admin should see shifts in unpublished terms", async () => {
      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: false,
      });

      const result = await shiftService.getShiftById(shiftId, volunteerId);
      expect(result.id).toBe(shiftId);
    });

    it("volunteer should not see shifts in unpublished terms", async () => {
      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: false,
      });

      scope.mockSession.setAsVolunteer({ id: volunteerId });

      const result = await shiftService.getShiftsByIds([shiftId]);
      expect(result).toHaveLength(0);
    });

    it("volunteer should see shifts in published terms", async () => {
      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: true,
      });

      scope.mockSession.setAsVolunteer({ id: volunteerId });

      const result = await shiftService.getShiftsByIds([shiftId]);
      expect(result).toHaveLength(1);
      expect(result[0]!.id).toBe(shiftId);
    });

    it("volunteer listWindow should exclude shifts from unpublished terms", async () => {
      await createPublishedClassInTerm({ publishTerm: false });

      scope.mockSession.setAsVolunteer({ id: volunteerId });

      const result = await shiftService.listWindow({
        cursor: "2026-07",
        userId: volunteerId,
      });
      expect(result.shifts).toHaveLength(0);
    });

    it("volunteer listWindow should include shifts from published terms", async () => {
      await createPublishedClassInTerm({ publishTerm: true });

      scope.mockSession.setAsVolunteer({ id: volunteerId });

      const result = await shiftService.listWindow({
        cursor: "2026-07",
        userId: volunteerId,
      });
      expect(result.shifts.length).toBeGreaterThanOrEqual(1);
    });

    it("listWindow month cursors follow Vancouver months at both edges", async () => {
      const termId = await termService.createTerm({
        name: `Test Term ${randomUUID()}`,
        startDate: "2026-06-01",
        endDate: "2026-08-31",
        holidays: [],
      });
      createdTermIds.push(termId);
      await termService.publishTerm(termId);
      // July 31 at 5 p.m. PDT is already August in UTC, as is June 30 for July.
      const classId = await createClass(termId, [
        slot([volunteerId], "2026-06-30", 17),
        slot([volunteerId], "2026-07-31", 17),
      ]);
      await publish(classId);
      scope.mockSession.setAsVolunteer({ id: volunteerId });

      const datesFor = async (cursor: string) => {
        const { shifts } = await shiftService.listWindow({
          cursor,
          userId: volunteerId,
        });
        return shifts.map((s) => s.date);
      };
      expect(await datesFor("2026-06")).toEqual(["2026-06-30"]);
      expect(await datesFor("2026-07")).toEqual(["2026-07-31"]);
      expect(await datesFor("2026-08")).toEqual([]);
    });

    it("instructor listWindow should return assigned shifts via exists() visibility query", async () => {
      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: true,
      });

      scope.mockSession.setAsInstructor({ id: instructorId });

      const result = await shiftService.listWindow({
        cursor: "2026-07",
        userId: instructorId,
      });
      expect(result.shifts.some((s) => s.id === shiftId)).toBe(true);
    });

    it("admin listWindow supports single-day date filter and publishedOnly", async () => {
      await createPublishedClassInTerm({ publishTerm: false });
      const { shiftId: publishedShiftId } = await createPublishedClassInTerm({
        publishTerm: true,
      });

      const publishedDay = await shiftService.listWindow({
        date: "2026-07-15",
        publishedOnly: true,
      });
      expect(publishedDay.cursor).toBe("2026-07-15");
      expect(publishedDay.prevCursor).toBe("2026-07-14");
      expect(publishedDay.nextCursor).toBe("2026-07-16");
      expect(publishedDay.shifts.map((s) => s.id)).toEqual([publishedShiftId]);

      const otherDay = await shiftService.listWindow({
        date: "2026-07-16",
        publishedOnly: true,
      });
      expect(otherDay.shifts).toEqual([]);
    });
  });

  describe("listAttendanceAlerts", () => {
    // 2026-07-15 10:00 America/Vancouver (PDT = UTC-7) is 17:00Z.
    const shiftStart = Temporal.Instant.from("2026-07-15T17:00:00Z");

    it("excludes unpublished terms, cancelled shifts, and shifts not yet started", async () => {
      await createPublishedClassInTerm({ publishTerm: false });

      const unpublishedAlerts = await shiftService.listAttendanceAlerts(
        shiftStart.add({ minutes: 20 }),
      );
      expect(unpublishedAlerts).toEqual([]);

      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: true,
      });

      const beforeStart = await shiftService.listAttendanceAlerts(
        shiftStart.subtract({ minutes: 5 }),
      );
      expect(beforeStart).toEqual([]);

      await scope.db
        .update(shift)
        .set({ canceled: true, cancelReason: "Weather" })
        .where(eq(shift.id, shiftId));
      const afterCancel = await shiftService.listAttendanceAlerts(
        shiftStart.add({ minutes: 20 }),
      );
      expect(afterCancel).toEqual([]);
    });

    it("excludes deactivated volunteers and alerts covering replacements instead of requesters", async () => {
      const { shiftId } = await createPublishedClassInTerm({
        publishTerm: true,
      });

      // Active assigned volunteer appears once past lateAfter (15m).
      const activeAlerts = await shiftService.listAttendanceAlerts(
        shiftStart.add({ minutes: 20 }),
      );
      expect(activeAlerts).toHaveLength(1);
      expect(activeAlerts[0]).toMatchObject({
        shiftId,
        volunteer: { id: volunteerId },
        status: "overdue",
      });

      // Deactivating the volunteer suppresses the missing check-in alert.
      await scope.db
        .update(user)
        .set({ status: "inactive" })
        .where(eq(user.id, volunteerId));

      const inactiveAlerts = await shiftService.listAttendanceAlerts(
        shiftStart.add({ minutes: 20 }),
      );
      expect(inactiveAlerts).toEqual([]);

      // Re-activate original volunteer and swap in an active covering volunteer.
      const replacementId = randomUUID();
      await scope.db
        .update(user)
        .set({ status: "active" })
        .where(eq(user.id, volunteerId));
      await scope.db.insert(user).values({
        id: replacementId,
        name: "Cover",
        lastName: "Volunteer",
        email: `cover-${Date.now()}-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      createdUserIds.push(replacementId);
      await scope.db.insert(volunteer).values({ userId: replacementId });
      await scope.db.insert(coverageRequest).values({
        shiftId,
        requestingVolunteerUserId: volunteerId,
        coveredByVolunteerUserId: replacementId,
        status: "resolved",
        category: "conflict",
        details: "Covering shift",
      });

      const swappedAlerts = await shiftService.listAttendanceAlerts(
        shiftStart.add({ minutes: 35 }),
      );
      expect(swappedAlerts).toHaveLength(1);
      expect(swappedAlerts[0]).toMatchObject({
        shiftId,
        volunteer: { id: replacementId },
        status: "missed-check-in",
      });
    });
  });
});
