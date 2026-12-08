import { and, eq, gt, inArray, lt } from "drizzle-orm";
import type { Drizzle, Transaction } from "@/server/db";
import { schedule, volunteerToSchedule } from "@/server/db/schema/schedule";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import { instantToJSDate } from "@/server/lib/temporal";

export async function lockCoverageRequestForShare(
  tx: Transaction,
  coverageRequestId: unknown,
  shiftId: string,
) {
  if (typeof coverageRequestId !== "string") return undefined;
  const [request] = await tx
    .select({
      status: coverageRequest.status,
      version: coverageRequest.version,
      requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
      coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
    })
    .from(coverageRequest)
    .where(
      and(
        eq(coverageRequest.id, coverageRequestId),
        eq(coverageRequest.shiftId, shiftId),
      ),
    )
    .for("share");
  return request;
}

/**
 * Get volunteer user IDs for a class who do NOT have a conflicting shift
 * overlapping with the given time window.
 */
export async function getEligibleCoverageVolunteerIds(
  db: Drizzle | Transaction,
  {
    classId,
    shiftStartAt,
    shiftEndAt,
    excludeUserId,
  }: {
    classId: string;
    shiftStartAt: Temporal.Instant;
    shiftEndAt: Temporal.Instant;
    excludeUserId: string;
  },
): Promise<string[]> {
  const schedules = await db
    .select({ id: schedule.id })
    .from(schedule)
    .where(eq(schedule.courseId, classId));

  const scheduleIds = schedules.map((s) => s.id);
  if (scheduleIds.length === 0) return [];

  const volunteers = await db
    .select({ userId: volunteerToSchedule.volunteerUserId })
    .from(volunteerToSchedule)
    .where(inArray(volunteerToSchedule.scheduleId, scheduleIds));

  const allVolunteerIds = [...new Set(volunteers.map((v) => v.userId))].filter(
    (id) => id !== excludeUserId,
  );

  if (allVolunteerIds.length === 0) return [];

  // Two shifts overlap when: shift.startAt < shiftEndAt AND shift.endAt > shiftStartAt
  const conflicting = await db
    .selectDistinct({ userId: volunteerToSchedule.volunteerUserId })
    .from(volunteerToSchedule)
    .innerJoin(shift, eq(shift.scheduleId, volunteerToSchedule.scheduleId))
    .where(
      and(
        inArray(volunteerToSchedule.volunteerUserId, allVolunteerIds),
        lt(shift.startAt, instantToJSDate(shiftEndAt)),
        gt(shift.endAt, instantToJSDate(shiftStartAt)),
        eq(shift.canceled, false),
      ),
    );

  const conflictingIds = new Set(conflicting.map((c) => c.userId));
  return allVolunteerIds.filter((id) => !conflictingIds.has(id));
}
