import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { AVAILABILITY_SLOTS, SLOTS_PER_DAY } from "@/constants";
import {
  course,
  coursePreference,
  coverageRequest,
  shift,
  term,
  user,
  volunteer,
  volunteerAvailability,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { IClassService } from "@/server/services/entity/classService";
import type { ICoverageService } from "@/server/services/entity/coverageService";
import type { ITermService } from "@/server/services/entity/termService";
import { getShiftAvailabilitySlots } from "@/utils/availabilityUtils";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

function availabilityWithSlots(slotIndexes: number[]): string {
  const bits = Array.from({ length: AVAILABILITY_SLOTS }, () => "0");
  for (const idx of slotIndexes) {
    bits[idx] = "1";
  }
  return bits.join("");
}

describe("CoverageService DB queries", () => {
  let scope: ITestServiceScope;
  let coverageService: ICoverageService;
  let termService: ITermService;
  let classService: IClassService;

  let createdUserIds: string[] = [];
  let createdTermIds: string[] = [];
  let createdClassIds: string[] = [];

  let volunteer1Id: string;
  let volunteer2Id: string;
  let volunteer3Id: string;
  let instructorId: string;
  let shiftId: string;

  beforeEach(async () => {
    scope = createTestScope();
    scope.mockSession.setAsAdmin();
    coverageService = scope.resolve<ICoverageService>("coverageService");
    termService = scope.resolve<ITermService>("termService");
    classService = scope.resolve<IClassService>("classService");

    volunteer1Id = randomUUID();
    volunteer2Id = randomUUID();
    volunteer3Id = randomUUID();
    instructorId = randomUUID();

    await scope.db.insert(user).values([
      {
        id: volunteer1Id,
        name: "Vol",
        lastName: "One",
        email: `cov-q-v1-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer2Id,
        name: "Vol",
        lastName: "Two",
        email: `cov-q-v2-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: volunteer3Id,
        name: "Vol",
        lastName: "Three",
        email: `cov-q-v3-${randomUUID()}@test.com`,
        role: "volunteer",
        status: "active",
        emailVerified: true,
      },
      {
        id: instructorId,
        name: "Inst",
        lastName: "One",
        email: `cov-q-i1-${randomUUID()}@test.com`,
        role: "instructor",
        status: "active",
        emailVerified: true,
      },
    ]);
    createdUserIds.push(volunteer1Id, volunteer2Id, volunteer3Id, instructorId);

    await scope.db
      .insert(volunteer)
      .values([
        { userId: volunteer1Id },
        { userId: volunteer2Id },
        { userId: volunteer3Id },
      ]);

    const today = Temporal.Now.plainDateISO();
    const startDate = today.add({ days: 1 }).toString();
    const shiftDate = today.add({ days: 30 }).toString();
    const endDate = today.add({ days: 60 }).toString();

    const termId = await termService.createTerm({
      name: `Future Coverage Term ${randomUUID()}`,
      startDate,
      endDate,
      holidays: [],
    });
    createdTermIds.push(termId);
    await termService.publishTerm(termId);

    const classId = await classService.createClass({
      termId,
      name: `Future Coverage Class ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("10:00:00"),
          localEndTime: Temporal.PlainTime.from("11:00:00"),
          volunteerUserIds: [volunteer1Id, volunteer2Id],
          preferredVolunteerCount: 2,
          instructorUserIds: [instructorId],
          rule: {
            type: "single",
            extraDates: [shiftDate],
          },
        },
      ],
    });
    createdClassIds.push(classId);
    await classService.publishClass(classId);

    const [createdShift] = await scope.db
      .select({ id: shift.id })
      .from(shift)
      .where(eq(shift.courseId, classId));
    shiftId = createdShift!.id;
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

  it("returns numeric totals, hydrated instructors, and enforces cr2 notExists exclusion", async () => {
    const req1Id = await coverageService.createCoverageRequest(volunteer1Id, {
      shiftId,
      category: "emergency",
      details: "First volunteer out",
    });
    const req2Id = await coverageService.createCoverageRequest(volunteer2Id, {
      shiftId,
      category: "health",
      details: "Second volunteer out",
    });

    // Admin sees both requests with numeric total and instructor hydrated via getViewSelectedFields
    const adminList = await coverageService.listCoverageRequests({});
    expect(typeof adminList.total).toBe("number");
    expect(adminList.total).toBe(2);
    expect(adminList.data[0]?.shift.instructors).toHaveLength(1);
    expect(adminList.data[0]?.shift.instructors[0]?.id).toBe(instructorId);

    // Volunteer 3 is not assigned yet -> sees both open requests
    scope.mockSession.setAsVolunteer({ id: volunteer3Id });
    const beforeFill = await coverageService.listCoverageRequests({
      status: "open",
    });
    expect(typeof beforeFill.total).toBe("number");
    expect(beforeFill.data.map((r) => r.id).sort()).toEqual(
      [req1Id, req2Id].sort(),
    );

    // Volunteer 3 fills req1 -> aliased cr2 notExists excludes req2 (another open request on same shift)
    await coverageService.fulfillCoverageRequest(volunteer3Id, req1Id);
    const afterFillOpen = await coverageService.listCoverageRequests({
      status: "open",
    });
    expect(afterFillOpen.data).toEqual([]);
    expect(afterFillOpen.total).toBe(0);

    // Volunteer 3 still sees req1 (the request they are covering)
    const afterFillAll = await coverageService.listCoverageRequests({});
    expect(afterFillAll.data.map((r) => r.id)).toEqual([req1Id]);
    expect(typeof afterFillAll.total).toBe("number");
    expect(afterFillAll.total).toBe(1);
  });

  it("returns an empty array for getCoverageRequestByIds([])", async () => {
    await expect(coverageService.getCoverageRequestByIds([])).resolves.toEqual(
      [],
    );
  });

  it("pages and counts only requests that match the viewer's availability", async () => {
    const shiftDate = Temporal.Now.plainDateISO().add({ days: 40 });
    const classId = await classService.createClass({
      termId: createdTermIds[0]!,
      name: `Three Shift Class ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [9, 12, 15].map((hour) => ({
        localStartTime: Temporal.PlainTime.from({ hour }),
        localEndTime: Temporal.PlainTime.from({ hour: hour + 1 }),
        volunteerUserIds: [volunteer1Id],
        preferredVolunteerCount: 1,
        instructorUserIds: [instructorId],
        rule: { type: "single", extraDates: [shiftDate.toString()] },
      })),
    });
    createdClassIds.push(classId);
    await classService.publishClass(classId);
    const shifts = await scope.db
      .select({ id: shift.id, startAt: shift.startAt })
      .from(shift)
      .where(eq(shift.courseId, classId))
      .orderBy(shift.startAt);
    const requestIds: string[] = [];
    for (const { id } of shifts) {
      requestIds.push(
        await coverageService.createCoverageRequest(volunteer1Id, {
          shiftId: id,
          category: "emergency",
          details: "Out",
        }),
      );
    }

    // Free for the first and last shifts, but not the one between them.
    const dayStart = (shiftDate.dayOfWeek - 1) * SLOTS_PER_DAY;
    await scope.db.insert(volunteerAvailability).values({
      volunteerUserId: volunteer3Id,
      termId: createdTermIds[0]!,
      slots: availabilityWithSlots(
        [18, 19, 30, 31].map((slot) => dayStart + slot),
      ),
    });
    scope.mockSession.setAsVolunteer({ id: volunteer3Id });

    const page = async (cursor?: number) => {
      const { data, total, nextCursor } =
        await coverageService.listCoverageRequests({
          matchesAvailability: true,
          sortOrder: "asc",
          perPage: 1,
          cursor,
        });
      return {
        ids: data.map(({ id }) => id),
        matches: data.map((request) => request.matchesAvailability),
        total,
        nextCursor,
      };
    };
    expect(await page()).toEqual({
      ids: [requestIds[0]],
      matches: [true],
      total: 2,
      nextCursor: 1,
    });
    expect(await page(1)).toEqual({
      ids: [requestIds[2]],
      matches: [true],
      total: 2,
      nextCursor: null,
    });
    // A stale cursor past the last match still reports how many match.
    expect(await page(2)).toEqual({
      ids: [],
      matches: [],
      total: 2,
      nextCursor: null,
    });
  });

  it("enforces permission boundaries, private search exclusions, and role-scoped filters", async () => {
    // Give volunteer1 a distinct preferredName and create a second class with a different location & category
    await scope.db
      .update(volunteer)
      .set({ preferredName: "SecretNick" })
      .where(eq(volunteer.userId, volunteer1Id));

    const shiftDate = Temporal.Now.plainDateISO().add({ days: 30 }).toString();
    const onlineClassId = await classService.createClass({
      termId: createdTermIds[0]!,
      name: `Online Yoga ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "Online Exercise",
      locationType: "MeetingLink",
      location: "https://example.com/yoga",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("13:00:00"),
          localEndTime: Temporal.PlainTime.from("14:00:00"),
          volunteerUserIds: [volunteer2Id],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: [shiftDate] },
        },
      ],
    });
    createdClassIds.push(onlineClassId);
    await classService.publishClass(onlineClassId);

    const [onlineShift] = await scope.db
      .select({ id: shift.id })
      .from(shift)
      .where(eq(shift.courseId, onlineClassId));

    const req1Id = await coverageService.createCoverageRequest(volunteer1Id, {
      shiftId,
      category: "emergency",
      details: "PrivateMedicalDetailToken",
      comments: "PrivateCommentToken",
    });
    const req2Id = await coverageService.createCoverageRequest(volunteer2Id, {
      shiftId: onlineShift!.id,
      category: "health",
      details: "Publicly hidden reason",
    });

    // Volunteer3 prefers only the online class
    await scope.db.insert(coursePreference).values({
      volunteerUserId: volunteer3Id,
      courseId: onlineClassId,
    });

    // Admin can search details, comments, and preferredName, and filter by category / volunteer
    const adminByDetail = await coverageService.listCoverageRequests({
      search: "PrivateMedicalDetailToken",
    });
    expect(adminByDetail.data.map((r) => r.id)).toEqual([req1Id]);

    const adminByPreferredName = await coverageService.listCoverageRequests({
      search: "SecretNick",
    });
    expect(adminByPreferredName.data.map((r) => r.id)).toEqual([req1Id]);

    const adminByCategory = await coverageService.listCoverageRequests({
      categories: ["health"],
      requestingVolunteerIds: [volunteer2Id],
    });
    expect(adminByCategory.data.map((r) => r.id)).toEqual([req2Id]);

    // Admin cannot use volunteer-only preferredClasses filter
    await expect(
      coverageService.listCoverageRequests({ preferredClasses: "only" }),
    ).rejects.toMatchObject({
      code: NeuronErrorCodes.FORBIDDEN,
    });

    // Volunteer session: private fields & preferredName must NOT match search
    scope.mockSession.setAsVolunteer({ id: volunteer3Id });

    expect(
      (
        await coverageService.listCoverageRequests({
          search: "PrivateMedicalDetailToken",
        })
      ).data,
    ).toEqual([]);
    expect(
      (
        await coverageService.listCoverageRequests({
          search: "PrivateCommentToken",
        })
      ).data,
    ).toEqual([]);
    expect(
      (await coverageService.listCoverageRequests({ search: "SecretNick" }))
        .data,
    ).toEqual([]);

    // Volunteer search DOES match course name, category, and legal volunteer name
    expect(
      (
        await coverageService.listCoverageRequests({ search: "Online Yoga" })
      ).data.map((r) => r.id),
    ).toEqual([req2Id]);

    // Location, class category, and preferredClasses (only / exclude) filters
    expect(
      (
        await coverageService.listCoverageRequests({
          locationTypes: ["MeetingLink"],
          classCategories: ["Online Exercise"],
        })
      ).data.map((r) => r.id),
    ).toEqual([req2Id]);

    expect(
      (
        await coverageService.listCoverageRequests({ preferredClasses: "only" })
      ).data.map((r) => r.id),
    ).toEqual([req2Id]);

    expect(
      (
        await coverageService.listCoverageRequests({
          preferredClasses: "exclude",
        })
      ).data.map((r) => r.id),
    ).toEqual([req1Id]);

    // Volunteer cannot pass admin-only filters
    await expect(
      coverageService.listCoverageRequests({ categories: ["emergency"] }),
    ).rejects.toBeInstanceOf(NeuronError);
    await expect(
      coverageService.listCoverageRequests({ categories: ["emergency"] }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.FORBIDDEN });
    await expect(
      coverageService.listCoverageRequests({
        requestingVolunteerIds: [volunteer1Id],
      }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.FORBIDDEN });
    await expect(
      coverageService.listCoverageRequests({
        coveringVolunteerIds: [volunteer1Id],
      }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.FORBIDDEN });
  });

  it("matches shifts against the answer for the shift's own term", async () => {
    const requestId = await coverageService.createCoverageRequest(
      volunteer1Id,
      { shiftId, category: "emergency", details: "Out" },
    );
    const otherTermId = await termService.createTerm({
      name: `Later Term ${randomUUID()}`,
      startDate: Temporal.Now.plainDateISO().add({ days: 90 }).toString(),
      endDate: Temporal.Now.plainDateISO().add({ days: 120 }).toString(),
      holidays: [],
    });
    createdTermIds.push(otherTermId);
    const shiftTermId = createdTermIds[0]!;

    const alwaysFree = "1".repeat(AVAILABILITY_SLOTS);
    const neverFree = "0".repeat(AVAILABILITY_SLOTS);
    const answer = (
      termId: string,
      slots: string,
      volunteerUserId = volunteer3Id,
    ) =>
      scope.db
        .insert(volunteerAvailability)
        .values({ volunteerUserId, termId, slots })
        .onConflictDoUpdate({
          target: [
            volunteerAvailability.volunteerUserId,
            volunteerAvailability.termId,
          ],
          set: { slots },
        });
    const readMatches = async () => ({
      list: (await coverageService.listCoverageRequests({})).data[0]
        ?.matchesAvailability,
      byId: (await coverageService.getCoverageRequestById(requestId))
        .matchesAvailability,
      filtered: (
        await coverageService.listCoverageRequests({
          matchesAvailability: true,
        })
      ).total,
    });
    scope.mockSession.setAsVolunteer({ id: volunteer3Id });

    // Another volunteer's answer, or one for another term, says nothing
    // about this shift for this volunteer.
    await answer(shiftTermId, alwaysFree, volunteer2Id);
    await answer(otherTermId, alwaysFree);
    expect(await readMatches()).toEqual({
      list: null,
      byId: null,
      filtered: 0,
    });

    await answer(shiftTermId, neverFree);
    expect(await readMatches()).toEqual({
      list: false,
      byId: false,
      filtered: 0,
    });

    await answer(shiftTermId, alwaysFree);
    await answer(otherTermId, neverFree);
    expect(await readMatches()).toEqual({
      list: true,
      byId: true,
      filtered: 1,
    });

    // A partial week: free for exactly the shift's slots matches, and missing
    // any one of them doesn't.
    const [timing] = await scope.db
      .select({ startAt: shift.startAt, endAt: shift.endAt })
      .from(shift)
      .where(eq(shift.id, shiftId));
    const shiftSlots = getShiftAvailabilitySlots(
      timing!.startAt,
      timing!.endAt,
    );
    const freeFor = (slots: number[]) => {
      const bits = neverFree.split("");
      for (const slot of slots) bits[slot] = "1";
      return bits.join("");
    };
    await answer(shiftTermId, freeFor(shiftSlots));
    expect(await readMatches()).toEqual({
      list: true,
      byId: true,
      filtered: 1,
    });
    await answer(shiftTermId, freeFor(shiftSlots.slice(1)));
    expect(await readMatches()).toEqual({
      list: false,
      byId: false,
      filtered: 0,
    });
    await answer(shiftTermId, alwaysFree);

    // With open shifts in both terms, the filter keeps each term's answer to
    // its own shifts.
    scope.mockSession.setAsAdmin();
    await termService.publishTerm(otherTermId);
    const laterClassId = await classService.createClass({
      termId: otherTermId,
      name: `Later Coverage Class ${randomUUID()}`,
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
            extraDates: [
              Temporal.Now.plainDateISO().add({ days: 100 }).toString(),
            ],
          },
        },
      ],
    });
    createdClassIds.push(laterClassId);
    await classService.publishClass(laterClassId);
    const [laterShift] = await scope.db
      .select({ id: shift.id })
      .from(shift)
      .where(eq(shift.courseId, laterClassId));
    scope.mockSession.setAsVolunteer({ id: volunteer1Id });
    const laterRequestId = await coverageService.createCoverageRequest(
      volunteer1Id,
      { shiftId: laterShift!.id, category: "emergency", details: "Out" },
    );

    scope.mockSession.setAsVolunteer({ id: volunteer3Id });
    const matchingIds = async () =>
      (
        await coverageService.listCoverageRequests({
          matchesAvailability: true,
        })
      ).data.map(({ id }) => id);
    expect(await matchingIds()).toEqual([requestId]);

    await answer(shiftTermId, neverFree);
    await answer(otherTermId, alwaysFree);
    expect(await matchingIds()).toEqual([laterRequestId]);
  });

  it("computes schedule conflicts for overlaps, adjacent shifts, handoffs, and deleted coverers", async () => {
    const shiftDate = Temporal.Now.plainDateISO().add({ days: 30 }).toString();

    // Base shift in beforeEach is 10:00-11:00 (volunteer1 & volunteer2).
    // Create an overlapping class (10:30-11:30) and an adjacent class (11:00-12:00) assigned to volunteer3.
    const overlapClassId = await classService.createClass({
      termId: createdTermIds[0]!,
      name: `Overlap Shift ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("10:30:00"),
          localEndTime: Temporal.PlainTime.from("11:30:00"),
          volunteerUserIds: [volunteer3Id],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: [shiftDate] },
        },
      ],
    });
    const adjacentClassId = await classService.createClass({
      termId: createdTermIds[0]!,
      name: `Adjacent Shift ${randomUUID()}`,
      lowerLevel: 1,
      upperLevel: 2,
      category: "literacy",
      schedules: [
        {
          localStartTime: Temporal.PlainTime.from("11:00:00"),
          localEndTime: Temporal.PlainTime.from("12:00:00"),
          volunteerUserIds: [volunteer2Id],
          preferredVolunteerCount: 1,
          instructorUserIds: [instructorId],
          rule: { type: "single", extraDates: [shiftDate] },
        },
      ],
    });
    createdClassIds.push(overlapClassId, adjacentClassId);
    await classService.publishClass(overlapClassId);
    await classService.publishClass(adjacentClassId);

    const [overlapShift] = await scope.db
      .select({ id: shift.id })
      .from(shift)
      .where(eq(shift.courseId, overlapClassId));
    const [adjacentShift] = await scope.db
      .select({ id: shift.id })
      .from(shift)
      .where(eq(shift.courseId, adjacentClassId));

    const openTargetReqId = await coverageService.createCoverageRequest(
      volunteer1Id,
      {
        shiftId,
        category: "emergency",
        details: "Need cover 10-11",
      },
    );
    const adjacentReqId = await coverageService.createCoverageRequest(
      volunteer2Id,
      {
        shiftId: adjacentShift!.id,
        category: "emergency",
        details: "Need cover 11-12",
      },
    );

    // Volunteer3 works 10:30-11:30 -> conflicts with 10:00-11:00 AND 11:00-12:00
    scope.mockSession.setAsVolunteer({ id: volunteer3Id });
    const withConflict = await coverageService.listCoverageRequests({
      involvement: "available",
    });
    expect(
      withConflict.data.find((r) => r.id === openTargetReqId)
        ?.hasScheduleConflict,
    ).toBe(true);

    const excluded = await coverageService.listCoverageRequests({
      involvement: "available",
      excludeConflicts: true,
    });
    expect(excluded.data).toEqual([]);

    // Volunteer3 hands off their 10:30-11:30 shift to a 4th volunteer -> no longer conflicted
    scope.mockSession.setAsAdmin();
    const volunteer4Id = randomUUID();
    await scope.db.insert(user).values({
      id: volunteer4Id,
      name: "Vol",
      lastName: "Four",
      email: `cov-q-v4-${randomUUID()}@test.com`,
      role: "volunteer",
      status: "active",
      emailVerified: true,
    });
    createdUserIds.push(volunteer4Id);
    await scope.db.insert(volunteer).values({ userId: volunteer4Id });

    const handoffReqId = await coverageService.createCoverageRequest(
      volunteer3Id,
      {
        shiftId: overlapShift!.id,
        category: "other",
        details: "Handing off overlapping shift",
      },
    );
    await coverageService.fulfillCoverageRequest(volunteer4Id, handoffReqId);

    scope.mockSession.setAsVolunteer({ id: volunteer3Id });
    const afterHandoff = await coverageService.listCoverageRequests({
      involvement: "available",
      excludeConflicts: true,
    });
    expect(afterHandoff.data.map((r) => r.id).sort()).toEqual(
      [openTargetReqId, adjacentReqId].sort(),
    );
    expect(
      afterHandoff.data.every((r) => r.hasScheduleConflict === false),
    ).toBe(true);

    // If the covering volunteer disappears (coveredByVolunteerUserId -> NULL),
    // canonical roster restores volunteer3, so conflict detection must treat them as conflicted again.
    await scope.db
      .update(coverageRequest)
      .set({ coveredByVolunteerUserId: null })
      .where(eq(coverageRequest.id, handoffReqId));

    const afterNullCoverer = await coverageService.listCoverageRequests({
      involvement: "available",
    });
    expect(
      afterNullCoverer.data.find((r) => r.id === openTargetReqId)
        ?.hasScheduleConflict,
    ).toBe(true);

    // Adjacent half-open boundary check: volunteer4 covers 10:30-11:30? Reassign vol4 to 10:00-11:00 and check 11:00-12:00!
    scope.mockSession.setAsAdmin();
    await coverageService.fulfillCoverageRequest(volunteer4Id, openTargetReqId);
    scope.mockSession.setAsVolunteer({ id: volunteer4Id });
    const adjacentCheck = await coverageService.listCoverageRequests({
      involvement: "available",
    });
    const adjacentItem = adjacentCheck.data.find((r) => r.id === adjacentReqId);
    expect(adjacentItem).toBeDefined();
    expect(adjacentItem?.hasScheduleConflict).toBe(false);
  });
});
