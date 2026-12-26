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
  not,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { getRemainingScheduleIds } from "./classQueries";
import { isOnEffectiveRoster } from "./shiftQueries";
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

/** Case-insensitive match against an already escaped pattern. */
export function ilikeEscaped(
  expression: SQLWrapper,
  pattern: string,
): SQL<unknown> {
  return sql`${expression} ILIKE ${pattern} ESCAPE '\\'`;
}

/** Matches a first name, a last name, or both joined by a space. */
export function nameMatches(
  person: { name: SQLWrapper; lastName: SQLWrapper },
  pattern: string,
): SQL<unknown> {
  return or(
    ilikeEscaped(person.name, pattern),
    ilikeEscaped(person.lastName, pattern),
    ilikeEscaped(sql`(${person.name} || ' ' || ${person.lastName})`, pattern),
  )!;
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

export async function requesterHasCheckedIn(
  db: Drizzle | Transaction,
  shiftId: string,
  volunteerUserId: string,
): Promise<boolean> {
  const rows = await requesterAttendanceQuery(
    db,
    shiftId,
    volunteerUserId,
  ).limit(1);
  return rows.length > 0;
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
  const scheduleIds = await getRemainingScheduleIds(
    db,
    eq(schedule.courseId, classId),
  );
  if (scheduleIds.length === 0) return [];

  const volunteers = await db
    .selectDistinct({ userId: volunteerToSchedule.volunteerUserId })
    .from(volunteerToSchedule)
    .where(
      and(
        inArray(volunteerToSchedule.scheduleId, scheduleIds),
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
