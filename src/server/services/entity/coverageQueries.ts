import {
  aliasedTable,
  and,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  lt,
  ne,
  notExists,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { AVAILABILITY_SLOTS, SLOTS_PER_DAY } from "@/constants";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { CoverageStatus } from "@/models/api/coverage";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import { schedule, volunteerToSchedule } from "@/server/db/schema/schedule";
import {
  coverageRequest,
  shift,
  shiftAttendance,
} from "@/server/db/schema/shift";
import { hasAnyAvailability } from "@/utils/availabilityUtils";

/**
 * Escape LIKE/ILIKE wildcard characters so user input is matched literally.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * SQL EXISTS predicate checking whether `volunteerUserId` is effectively working
 * another non-cancelled published shift that overlaps [shiftStartAt, shiftEndAt).
 * Accounts for both base schedule assignments (minus resolved handoffs) and
 * shifts the volunteer has stepped up to cover.
 */
export function volunteerScheduleConflictExists(
  db: Drizzle | Transaction,
  {
    volunteerUserId,
    excludeShiftId,
    shiftStartAt,
    shiftEndAt,
  }: {
    volunteerUserId: string;
    excludeShiftId: string | SQLWrapper;
    shiftStartAt: Temporal.Instant | SQLWrapper;
    shiftEndAt: Temporal.Instant | SQLWrapper;
  },
): SQL<unknown> {
  const conflictShift = aliasedTable(shift, "conflict_shift");
  const conflictCourse = aliasedTable(course, "conflict_course");
  const conflictTerm = aliasedTable(term, "conflict_term");
  const conflictVts = aliasedTable(volunteerToSchedule, "conflict_vts");
  const conflictCrOut = aliasedTable(coverageRequest, "conflict_cr_out");
  const conflictCrIn = aliasedTable(coverageRequest, "conflict_cr_in");

  return exists(
    db
      .select({ one: sql`1` })
      .from(conflictShift)
      .innerJoin(conflictCourse, eq(conflictShift.courseId, conflictCourse.id))
      .innerJoin(conflictTerm, eq(conflictCourse.termId, conflictTerm.id))
      .where(
        and(
          ne(conflictShift.id, excludeShiftId),
          eq(conflictShift.canceled, false),
          eq(conflictTerm.published, true),
          lt(conflictShift.startAt, shiftEndAt),
          gt(conflictShift.endAt, shiftStartAt),
          or(
            // Assigned via base schedule and NOT handed off via resolved coverage
            and(
              exists(
                db
                  .select({ one: sql`1` })
                  .from(conflictVts)
                  .where(
                    and(
                      eq(conflictVts.scheduleId, conflictShift.scheduleId),
                      eq(conflictVts.volunteerUserId, volunteerUserId),
                    ),
                  ),
              ),
              notExists(
                db
                  .select({ one: sql`1` })
                  .from(conflictCrOut)
                  .where(
                    and(
                      eq(conflictCrOut.shiftId, conflictShift.id),
                      eq(
                        conflictCrOut.requestingVolunteerUserId,
                        volunteerUserId,
                      ),
                      eq(conflictCrOut.status, CoverageStatus.resolved),
                    ),
                  ),
              ),
            ),
            // Covering another shift via resolved coverage
            exists(
              db
                .select({ one: sql`1` })
                .from(conflictCrIn)
                .where(
                  and(
                    eq(conflictCrIn.shiftId, conflictShift.id),
                    eq(conflictCrIn.coveredByVolunteerUserId, volunteerUserId),
                    eq(conflictCrIn.status, CoverageStatus.resolved),
                  ),
                ),
            ),
          ),
        ),
      ),
  );
}

export async function hasVolunteerScheduleConflict(
  db: Drizzle | Transaction,
  params: {
    volunteerUserId: string;
    excludeShiftId: string;
    shiftStartAt: Temporal.Instant;
    shiftEndAt: Temporal.Instant;
  },
): Promise<boolean> {
  const [row] = await db
    .select({
      hasConflict: volunteerScheduleConflictExists(db, params).mapWith(Boolean),
    })
    .from(sql`(SELECT 1) AS _conflict_check`);

  return Boolean(row?.hasConflict);
}

/**
 * SQL boolean expression checking whether every 30-minute slot spanned by
 * [shiftStartAt, shiftEndAt) in `timeZone` is '1' in the 336-bit availability string.
 * Mirrors `doesShiftMatchAvailability` in `src/utils/availabilityUtils.ts`.
 */
export function shiftMatchesAvailabilitySql(
  availabilityBits: string | undefined,
  shiftStartAt: SQLWrapper,
  shiftEndAt: SQLWrapper,
  timeZone: string = NEURON_TIMEZONE,
): SQL<boolean> {
  if (!availabilityBits || !hasAnyAvailability(availabilityBits)) {
    return sql<boolean>`false`;
  }

  const doubled = availabilityBits + availabilityBits;
  const localStart = sql`(${shiftStartAt} AT TIME ZONE ${timeZone})`;
  const localEnd = sql`(${shiftEndAt} AT TIME ZONE ${timeZone})`;

  const startSlot = sql`((EXTRACT(ISODOW FROM ${localStart})::int - 1) * ${SLOTS_PER_DAY} + (EXTRACT(HOUR FROM ${localStart})::int * 60 + EXTRACT(MINUTE FROM ${localStart})::int) / 30)`;
  const endMinutes = sql`(EXTRACT(HOUR FROM ${localEnd})::int * 60 + EXTRACT(MINUTE FROM ${localEnd})::int + CASE WHEN EXTRACT(SECOND FROM ${localEnd}) > 0 THEN 1 ELSE 0 END)`;
  const endSlotRaw = sql`((EXTRACT(ISODOW FROM ${localEnd})::int - 1) * ${SLOTS_PER_DAY} + (${endMinutes} + 29) / 30)`;
  const slotCount = sql`LEAST(${AVAILABILITY_SLOTS}, GREATEST(1, CASE WHEN ${endSlotRaw} > ${startSlot} THEN ${endSlotRaw} - ${startSlot} WHEN ${endSlotRaw} < ${startSlot} THEN (${AVAILABILITY_SLOTS} - ${startSlot}) + ${endSlotRaw} ELSE 1 END))`;

  return sql<boolean>`substring(${doubled}, ${startSlot} + 1, ${slotCount}) = repeat('1', ${slotCount})`;
}

// Attendance is authoritative, including a check-in recorded before class starts.
export function requesterAttendanceQuery(
  db: Drizzle | Transaction,
  shiftId: string | SQLWrapper,
  requesterId: string | SQLWrapper,
) {
  return db
    .select({ checkedInAt: shiftAttendance.checkedInAt })
    .from(shiftAttendance)
    .where(
      and(
        eq(shiftAttendance.shiftId, shiftId),
        eq(shiftAttendance.userId, requesterId),
        isNotNull(shiftAttendance.checkedInAt),
      ),
    );
}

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
        lt(shift.startAt, shiftEndAt),
        gt(shift.endAt, shiftStartAt),
        eq(shift.canceled, false),
      ),
    );

  const conflictingIds = new Set(conflicting.map((c) => c.userId));
  return allVolunteerIds.filter((id) => !conflictingIds.has(id));
}
