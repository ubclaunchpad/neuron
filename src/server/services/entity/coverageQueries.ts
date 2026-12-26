import {
  aliasedTable,
  and,
  eq,
  exists,
  gt,
  isNotNull,
  lt,
  ne,
  not,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { hasRemainingSchedule } from "./classQueries";
import { isOnEffectiveRoster } from "./shiftQueries";
import { SLOTS_PER_DAY } from "@/constants";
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

/**
 * Escape LIKE/ILIKE wildcard characters so user input is matched literally.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * SQL EXISTS predicate checking whether `volunteerUserId` is effectively working
 * a non-cancelled published shift that overlaps [shiftStartAt, shiftEndAt), other
 * than `excludeShiftId`.
 */
export function volunteerScheduleConflictExists(
  db: Drizzle | Transaction,
  {
    volunteerUserId,
    excludeShiftId,
    shiftStartAt,
    shiftEndAt,
  }: {
    volunteerUserId: string | SQLWrapper;
    excludeShiftId?: string | SQLWrapper;
    shiftStartAt: Temporal.Instant | SQLWrapper;
    shiftEndAt: Temporal.Instant | SQLWrapper;
  },
): SQL<unknown> {
  const conflictShift = aliasedTable(shift, "conflict_shift");
  const conflictCourse = aliasedTable(course, "conflict_course");
  const conflictTerm = aliasedTable(term, "conflict_term");

  return exists(
    db
      .select({ one: sql`1` })
      .from(conflictShift)
      .innerJoin(conflictCourse, eq(conflictShift.courseId, conflictCourse.id))
      .innerJoin(conflictTerm, eq(conflictCourse.termId, conflictTerm.id))
      .where(
        and(
          excludeShiftId ? ne(conflictShift.id, excludeShiftId) : undefined,
          eq(conflictShift.canceled, false),
          eq(conflictTerm.published, true),
          eq(conflictCourse.published, true),
          lt(conflictShift.startAt, shiftEndAt),
          gt(conflictShift.endAt, shiftStartAt),
          isOnEffectiveRoster(db, conflictShift.id, volunteerUserId),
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
  availabilityBits: SQLWrapper,
  shiftStartAt: SQLWrapper,
  shiftEndAt: SQLWrapper,
  timeZone: string = NEURON_TIMEZONE,
): SQL<boolean> {
  // Sample actual instants every 30 minutes across [shiftStartAt, shiftEndAt)
  // plus the final microsecond before shiftEndAt (capped at ~1 week) so week
  // wraparound and DST transitions match `doesShiftMatchAvailability`.
  const sampleLocal = sql`(sample_points.ts AT TIME ZONE ${timeZone})`;
  const sampleSlot = sql`((EXTRACT(ISODOW FROM ${sampleLocal})::int - 1) * ${SLOTS_PER_DAY} + (EXTRACT(HOUR FROM ${sampleLocal})::int * 60 + EXTRACT(MINUTE FROM ${sampleLocal})::int) / 30)`;

  return sql<boolean>`(
    ${shiftEndAt} > ${shiftStartAt}
    AND NOT EXISTS (
      SELECT 1
      FROM (
        SELECT ts
        FROM generate_series(
          ${shiftStartAt},
          LEAST(${shiftEndAt} - interval '1 microsecond', ${shiftStartAt} + interval '7 days 2 hours'),
          interval '30 minutes'
        ) AS ts
        UNION ALL
        SELECT ${shiftEndAt} - interval '1 microsecond'
      ) AS sample_points
      WHERE substring(${availabilityBits}::text, ${sampleSlot} + 1, 1) <> '1'
    )
  )`;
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
 * Get volunteers on a class's remaining schedules who are free during the given
 * time window. Anyone already working the shift itself is not free.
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
  const volunteers = await db
    .selectDistinct({ userId: volunteerToSchedule.volunteerUserId })
    .from(volunteerToSchedule)
    .innerJoin(schedule, eq(schedule.id, volunteerToSchedule.scheduleId))
    .where(
      and(
        eq(schedule.courseId, classId),
        hasRemainingSchedule(db),
        ne(volunteerToSchedule.volunteerUserId, excludeUserId),
        not(
          volunteerScheduleConflictExists(db, {
            volunteerUserId: volunteerToSchedule.volunteerUserId,
            shiftStartAt,
            shiftEndAt,
          }),
        ),
      ),
    );
  return volunteers.map(({ userId }) => userId);
}
