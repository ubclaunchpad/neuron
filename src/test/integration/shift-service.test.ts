import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { randomUUID } from "crypto";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import {
  coverageRequest,
  schedule,
  volunteerToSchedule,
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

  async function createPublishedClassInTerm(opts?: {
    publishTerm?: boolean;
  }): Promise<{ termId: string; classId: string; shiftId: string }> {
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

    await classService.publishClass(classId);

    const shifts = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, classId));
    const shiftId = shifts[0]!.id;

    return { termId, classId, shiftId };
  }

  it("keeps draft and hidden classes and historical assignments in the editor", async () => {
    const { classId, termId, shiftId } = await createPublishedClassInTerm({
      publishTerm: true,
    });
    const hidden = await createPublishedClassInTerm();
    const draftId = await classService.createClass({
      termId,
      name: "Private draft",
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("13:00:00"),
          localEndTime: Temporal.PlainTime.from("14:00:00"),
          volunteerUserIds: [volunteerId],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: ["2026-07-17"] },
        },
      ],
    });
    createdClassIds.push(draftId);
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
        endedFrom: "2026-07-16",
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

  it("exposes shift and coverage contacts only to the effective roster and distinguishes redacted from empty rosters", async () => {
    const { shiftId, classId, termId } = await createPublishedClassInTerm({
      publishTerm: true,
    });
    const subId = randomUUID();
    const otherInstructor = randomUUID();
    const colleague = randomUUID();
    const adminId = randomUUID();
    await scope.db.insert(user).values(
      [subId, otherInstructor, colleague, adminId].map((userId) => ({
        id: userId,
        name: "Other",
        lastName: "Staff",
        email: `${userId}@test.com`,
        role:
          userId === otherInstructor
            ? ("instructor" as const)
            : userId === adminId
              ? ("admin" as const)
              : ("volunteer" as const),
        status: "active" as const,
        emailVerified: true,
      })),
    );
    createdUserIds.push(subId, otherInstructor, colleague, adminId);
    await scope.db
      .insert(volunteer)
      .values([{ userId: subId }, { userId: colleague }]);

    const caller = appRouter.createCaller(scope.container.cradle);
    const [slot] = (await caller.class.byId({ classId })).schedules;
    await scope.db
      .insert(volunteerToSchedule)
      .values({ scheduleId: slot!.id, volunteerUserId: colleague });

    // Unrelated instructor sees redacted (undefined) shift roster
    scope.mockSession.setAsInstructor({ id: otherInstructor });
    expect((await caller.shift.byId({ shiftId })).volunteers).toBeUndefined();

    // Assigned volunteer sees co-volunteer contact info
    scope.mockSession.setAsVolunteer({ id: volunteerId });
    expect((await caller.shift.byId({ shiftId })).volunteers).toContainEqual(
      expect.objectContaining({
        id: colleague,
        email: `${colleague}@test.com`,
      }),
    );

    // Open coverage request: unassigned volunteer sees no shift roster before handoff
    const [req] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId,
        requestingVolunteerUserId: volunteerId,
        status: "open",
        category: "conflict",
        details: "Need cover",
      })
      .returning();
    const requestId = req!.id;

    const [volRow] = await scope.db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, volunteerId));
    const volunteerEmail = volRow!.email;

    scope.mockSession.setAsVolunteer({ id: subId });
    expect((await caller.shift.byId({ shiftId })).volunteers).toBeUndefined();
    const openDetail = await caller.coverage.byId({
      coverageRequestId: requestId,
    });
    expect(openDetail.shift.volunteers).toBeUndefined();
    expect(openDetail.requestingVolunteer).toMatchObject({
      id: volunteerId,
      name: "Vol",
      lastName: "One",
    });
    expect(openDetail.requestingVolunteer.email).toBeUndefined();
    expect(JSON.stringify(openDetail)).not.toContain(colleague);
    expect(JSON.stringify(openDetail)).not.toContain(volunteerEmail);
    const openList = await caller.coverage.list({});
    const openRow = openList.data.find((r) => r.id === requestId);
    expect(openRow).toBeDefined();
    expect(openRow!.shift.volunteers).toBeUndefined();
    expect(openRow!.requestingVolunteer.email).toBeUndefined();
    expect(JSON.stringify(openRow)).not.toContain(colleague);
    expect(JSON.stringify(openRow)).not.toContain(volunteerEmail);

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
        expect.objectContaining({
          id: colleague,
          email: `${colleague}@test.com`,
        }),
      ]),
    );
    const subCoverageDetail = await caller.coverage.byId({
      coverageRequestId: requestId,
    });
    expect(subCoverageDetail.requestingVolunteer.email).toBe(volunteerEmail);
    expect(subCoverageDetail.shift.volunteers).toContainEqual(
      expect.objectContaining({
        id: colleague,
        email: `${colleague}@test.com`,
      }),
    );
    const subCoverageRow = (await caller.coverage.list({})).data.find(
      (r) => r.id === requestId,
    );
    expect(subCoverageRow?.requestingVolunteer.email).toBe(volunteerEmail);
    expect(subCoverageRow?.shift.volunteers).toContainEqual(
      expect.objectContaining({
        id: colleague,
        email: `${colleague}@test.com`,
      }),
    );

    // Replaced volunteer loses shift roster in both shift and coverage, while keeping own handoff context & coverer contact
    scope.mockSession.setAsVolunteer({ id: volunteerId });
    const replacedShift = await caller.shift.byId({ shiftId });
    expect(replacedShift.volunteers).toBeUndefined();
    expect(replacedShift).toMatchObject({
      coverageRequest: { coveredByVolunteer: { id: subId } },
    });
    expect(JSON.stringify(replacedShift)).not.toContain(colleague);

    const replacedCoverageDetail = await caller.coverage.byId({
      coverageRequestId: requestId,
    });
    expect(replacedCoverageDetail.shift.volunteers).toBeUndefined();
    expect(replacedCoverageDetail.coveringVolunteer).toMatchObject({
      id: subId,
      email: `${subId}@test.com`,
    });
    expect(JSON.stringify(replacedCoverageDetail)).not.toContain(colleague);

    const replacedCoverageRow = (await caller.coverage.list({})).data.find(
      (r) => r.id === requestId,
    );
    expect(replacedCoverageRow?.shift.volunteers).toBeUndefined();
    expect(replacedCoverageRow?.coveringVolunteer?.email).toBe(
      `${subId}@test.com`,
    );
    expect(JSON.stringify(replacedCoverageRow)).not.toContain(colleague);

    // Authorized viewer on a genuinely unstaffed shift receives an empty array (not undefined)
    scope.mockSession.setAsAdmin({ id: adminId });
    const unstaffedClassId = await classService.createClass({
      termId,
      name: `Unstaffed Class ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("12:00:00"),
          localEndTime: Temporal.PlainTime.from("13:00:00"),
          volunteerUserIds: [],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: ["2026-07-16"] },
        },
      ],
    });
    createdClassIds.push(unstaffedClassId);
    await classService.publishClass(unstaffedClassId);
    const [unstaffedShift] = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, unstaffedClassId));

    expect(
      (await caller.shift.byId({ shiftId: unstaffedShift!.id })).volunteers,
    ).toEqual([]);
    scope.mockSession.setAsInstructor({ id: instructorId });
    expect(
      (await caller.shift.byId({ shiftId: unstaffedShift!.id })).volunteers,
    ).toEqual([]);
  }, 20000);

  it("hides legacy drafts with shifts and rejects hidden-term coverage direct links consistently", async () => {
    const adminId = randomUUID();
    const subId = randomUUID();
    const unrelatedId = randomUUID();
    await scope.db.insert(user).values([
      {
        id: adminId,
        name: "Admin",
        lastName: "User",
        email: `${adminId}@test.com`,
        role: "admin",
        status: "active",
        emailVerified: true,
      },
      {
        id: subId,
        name: "Sub",
        lastName: "User",
        email: `${subId}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: unrelatedId,
        name: "Unrelated",
        lastName: "User",
        email: `${unrelatedId}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
    ]);
    createdUserIds.push(adminId, subId, unrelatedId);
    await scope.db
      .insert(volunteer)
      .values([{ userId: subId }, { userId: unrelatedId }]);

    const caller = appRouter.createCaller(scope.container.cradle);

    // 1. Legacy draft class (unpublished course in a published term) with a stored shift & coverage request
    const pubTermId = await termService.createTerm({
      name: `Published Term ${randomUUID()}`,
      startDate: "2026-06-01",
      endDate: "2026-08-31",
      holidays: [],
    });
    createdTermIds.push(pubTermId);
    await termService.publishTerm(pubTermId);

    const draftClassId = await classService.createClass({
      termId: pubTermId,
      name: `Legacy Draft ${randomUUID()}`,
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
          rule: { type: "single", extraDates: ["2026-07-15"] },
        },
      ],
    });
    createdClassIds.push(draftClassId);
    const [draftSlot] = (await caller.class.byId({ classId: draftClassId }))
      .schedules;
    const draftShiftId = await shiftService.createShift({
      scheduleId: draftSlot!.id,
      date: Temporal.PlainDate.from("2026-07-15"),
      startAt: Temporal.Instant.from("2026-07-15T17:00:00Z"),
      endAt: Temporal.Instant.from("2026-07-15T18:00:00Z"),
    });
    const [draftReq] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId: draftShiftId,
        requestingVolunteerUserId: volunteerId,
        status: "open",
        category: "conflict",
        details: "Draft shift cover",
      })
      .returning();

    // Admin sees the legacy draft shift and coverage, except when requesting publishedOnly
    scope.mockSession.setAsAdmin({ id: adminId });
    expect((await caller.shift.byId({ shiftId: draftShiftId })).id).toBe(
      draftShiftId,
    );
    expect(
      (await caller.coverage.byId({ coverageRequestId: draftReq!.id })).id,
    ).toBe(draftReq!.id);
    expect((await caller.coverage.list({})).data.map((r) => r.id)).toContain(
      draftReq!.id,
    );
    expect(
      (await caller.coverage.list({ publishedOnly: true })).data.map(
        (r) => r.id,
      ),
    ).not.toContain(draftReq!.id);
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
      ).not.toContain(draftReq!.id);
      await expect(
        caller.coverage.byId({ coverageRequestId: draftReq!.id }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Unable to find coverage request",
      });
    }

    // 2. Hidden-term coverage direct links return the same BAD_REQUEST as a nonexistent ID (never an internal error)
    scope.mockSession.setAsAdmin({ id: adminId });
    const hidden = await createPublishedClassInTerm({ publishTerm: false });
    const [hiddenReq] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId: hidden.shiftId,
        requestingVolunteerUserId: volunteerId,
        coveredByVolunteerUserId: subId,
        status: "resolved",
        category: "conflict",
        details: "Hidden term cover",
      })
      .returning();

    // Admin can still open hidden-term coverage direct links
    expect(
      (await caller.coverage.byId({ coverageRequestId: hiddenReq!.id })).id,
    ).toBe(hiddenReq!.id);

    // Unrelated volunteer, requester, and substitute all get identical BAD_REQUEST to a missing ID
    for (const volId of [unrelatedId, volunteerId, subId]) {
      scope.mockSession.setAsVolunteer({ id: volId });
      for (const reqId of [hiddenReq!.id, randomUUID()]) {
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
    const [draftCoveredReq] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId: draftShiftId,
        requestingVolunteerUserId: unrelatedId,
        coveredByVolunteerUserId: subId,
        status: "resolved",
        category: "conflict",
        details: "Draft shift covered",
      })
      .returning();

    const coverageService = scope.container.cradle.coverageService;
    for (const target of [
      {
        shiftId: draftShiftId,
        requestId: draftReq!.id,
        coveredRequestId: draftCoveredReq!.id,
      },
      {
        shiftId: hidden.shiftId,
        requestId: hiddenReq!.id,
        coveredRequestId: hiddenReq!.id,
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

    // 5. Legacy draft assignment does not flag a schedule conflict or block covering an overlapping published shift
    const futureDate = Temporal.Now.plainDateISO(NEURON_TIMEZONE).add({
      days: 14,
    });
    const futureDateStr = futureDate.toString();
    const futureStartAt = futureDate
      .toZonedDateTime({
        timeZone: NEURON_TIMEZONE,
        plainTime: Temporal.PlainTime.from("10:00:00"),
      })
      .toInstant();
    const futureEndAt = futureStartAt.add({ hours: 1 });

    const futureTermId = await termService.createTerm({
      name: `Future Term ${randomUUID()}`,
      startDate: futureDate.subtract({ days: 7 }).toString(),
      endDate: futureDate.add({ days: 30 }).toString(),
      holidays: [],
    });
    createdTermIds.push(futureTermId);
    await termService.publishTerm(futureTermId);

    const futureDraftClassId = await classService.createClass({
      termId: futureTermId,
      name: `Future Legacy Draft ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("10:00:00"),
          localEndTime: Temporal.PlainTime.from("11:00:00"),
          volunteerUserIds: [subId],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: [futureDateStr] },
        },
      ],
    });
    createdClassIds.push(futureDraftClassId);
    const [futureDraftSlot] = (
      await caller.class.byId({ classId: futureDraftClassId })
    ).schedules;
    await shiftService.createShift({
      scheduleId: futureDraftSlot!.id,
      date: futureDate,
      startAt: futureStartAt,
      endAt: futureEndAt,
    });

    const futurePublishedClassId = await classService.createClass({
      termId: futureTermId,
      name: `Future Published Class ${randomUUID()}`,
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
          rule: { type: "single", extraDates: [futureDateStr] },
        },
        {
          localStartTime: Temporal.PlainTime.from("14:00:00"),
          localEndTime: Temporal.PlainTime.from("15:00:00"),
          volunteerUserIds: [subId],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: [futureDateStr] },
        },
      ],
    });
    createdClassIds.push(futurePublishedClassId);
    await classService.publishClass(futurePublishedClassId);
    const futurePublishedShifts = await scope.db
      .select()
      .from(shift)
      .where(eq(shift.courseId, futurePublishedClassId));
    const futurePublishedShift = futurePublishedShifts.find(
      (s) => s.startAt.epochMilliseconds === futureStartAt.epochMilliseconds,
    )!;
    const [futureOpenReq] = await scope.db
      .insert(coverageRequest)
      .values({
        shiftId: futurePublishedShift.id,
        requestingVolunteerUserId: volunteerId,
        status: "open",
        category: "conflict",
        details: "Need cover for published shift",
      })
      .returning();

    // Eligible coverage notification query also ignores overlapping legacy-draft shifts
    const eligibleIds = await getEligibleCoverageVolunteerIds(scope.db, {
      classId: futurePublishedClassId,
      shiftStartAt: futureStartAt,
      shiftEndAt: futureEndAt,
      excludeUserId: volunteerId,
    });
    expect(eligibleIds).toContain(subId);

    scope.mockSession.setAsVolunteer({ id: subId });
    const futureDetail = await caller.coverage.byId({
      coverageRequestId: futureOpenReq!.id,
    });
    expect(futureDetail.hasScheduleConflict).toBe(false);
    await expect(
      caller.coverage.fillCoverageRequest({
        coverageRequestId: futureOpenReq!.id,
      }),
    ).resolves.toBeUndefined();
  }, 25000);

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
