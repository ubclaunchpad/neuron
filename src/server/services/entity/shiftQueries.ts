import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  lte,
  notExists,
  sql,
} from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import { notificationEvent } from "@/server/db/schema/notification";
import {
  instructorToSchedule,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import {
  coverageRequest,
  shift,
  shiftAttendance,
} from "@/server/db/schema/shift";
import { user } from "@/server/db/schema/user";
import { instantToJSDate, jsDateToInstant } from "@/server/lib/temporal";

export async function lockShiftForShare(tx: Transaction, shiftId: unknown) {
  if (typeof shiftId !== "string") return undefined;
  const [row] = await tx
    .select({
      startAt: shift.startAt,
      canceled: shift.canceled,
      scheduleId: shift.scheduleId,
      className: course.name,
      termPublished: term.published,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(eq(shift.id, shiftId))
    .for("share", { of: shift });
  return row ? { ...row, startAt: jsDateToInstant(row.startAt) } : undefined;
}

/**
 * Get the effective volunteer roster for a shift, accounting for coverage swaps.
 * Original volunteers with resolved coverage are replaced by covering volunteers.
 */
export async function getEffectiveShiftVolunteers(
  db: Drizzle | Transaction,
  scheduleId: string,
  shiftId: string,
  { activeOnly = true } = {},
) {
  // Get all original volunteers for the schedule
  const originalVolunteers = await db
    .select({
      userId: volunteerToSchedule.volunteerUserId,
      email: user.email,
      name: user.name,
      lastName: user.lastName,
    })
    .from(volunteerToSchedule)
    .innerJoin(user, eq(user.id, volunteerToSchedule.volunteerUserId))
    .where(
      and(
        eq(volunteerToSchedule.scheduleId, scheduleId),
        activeOnly ? eq(user.status, UserStatus.active) : undefined,
      ),
    );

  // Get resolved coverage requests for this shift
  const resolvedCoverage = await db
    .select({
      requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
      coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
    })
    .from(coverageRequest)
    .where(
      and(
        eq(coverageRequest.shiftId, shiftId),
        eq(coverageRequest.status, CoverageStatus.resolved),
        isNotNull(coverageRequest.coveredByVolunteerUserId),
      ),
    );

  // Build sets for quick lookup
  const replacedUserIds = new Set(
    resolvedCoverage.map((c) => c.requestingVolunteerUserId),
  );
  const coveringUserIds = resolvedCoverage
    .map((c) => c.coveredByVolunteerUserId)
    .filter((id): id is string => id != null);

  // Start with original volunteers minus those replaced by coverage
  const effectiveVolunteers = originalVolunteers
    .filter((v) => !replacedUserIds.has(v.userId))
    .map((v) => ({
      userId: v.userId,
      email: v.email,
      name: `${v.name} ${v.lastName}`,
    }));

  // Add covering volunteers
  if (coveringUserIds.length > 0) {
    const coveringUsers = await db
      .select({
        userId: user.id,
        email: user.email,
        name: user.name,
        lastName: user.lastName,
      })
      .from(user)
      .where(
        and(
          inArray(user.id, coveringUserIds),
          activeOnly ? eq(user.status, UserStatus.active) : undefined,
        ),
      );

    for (const u of coveringUsers) {
      effectiveVolunteers.push({
        userId: u.userId,
        email: u.email,
        name: `${u.name} ${u.lastName}`,
      });
    }
  }

  return Array.from(
    new Map(
      effectiveVolunteers.map((volunteer) => [volunteer.userId, volunteer]),
    ).values(),
  );
}

export async function getShiftVolunteerRecipients(
  db: Drizzle | Transaction,
  shiftId: string,
) {
  const [shiftRow] = await db
    .select({ scheduleId: shift.scheduleId })
    .from(shift)
    .where(eq(shift.id, shiftId));
  if (!shiftRow) return [];
  return getEffectiveShiftVolunteers(db, shiftRow.scheduleId, shiftId);
}

export async function getMissingShiftVolunteerNames(
  db: Drizzle | Transaction,
  shiftId: string,
  scheduleId?: string,
): Promise<string[]> {
  if (!scheduleId) {
    const [row] = await db
      .select({ scheduleId: shift.scheduleId })
      .from(shift)
      .where(eq(shift.id, shiftId));
    if (!row) return [];
    scheduleId = row.scheduleId;
  }
  const roster = await getEffectiveShiftVolunteers(db, scheduleId, shiftId);
  if (roster.length === 0) return [];
  const attendance = await db
    .select({ userId: shiftAttendance.userId })
    .from(shiftAttendance)
    .where(eq(shiftAttendance.shiftId, shiftId));
  const checkedIn = new Set(attendance.map((row) => row.userId));
  return roster
    .filter(({ userId }) => !checkedIn.has(userId))
    .map(({ name }) => name)
    .sort();
}

export async function getShiftNotificationRecipients(
  db: Drizzle | Transaction,
  shiftId: string,
) {
  const [shiftRow] = await db
    .select({ scheduleId: shift.scheduleId })
    .from(shift)
    .where(eq(shift.id, shiftId));
  if (!shiftRow) return [];

  const volunteers = await getEffectiveShiftVolunteers(
    db,
    shiftRow.scheduleId,
    shiftId,
  );
  const instructors = await db
    .select({ userId: user.id, email: user.email })
    .from(instructorToSchedule)
    .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
    .where(
      and(
        eq(instructorToSchedule.scheduleId, shiftRow.scheduleId),
        eq(user.status, UserStatus.active),
      ),
    );
  return [...volunteers, ...instructors];
}

export async function findDueShiftReminders(
  db: Drizzle | Transaction,
  { now, deadline }: { now: Temporal.Instant; deadline: Temporal.Instant },
) {
  const rows = await db
    .select({
      id: shift.id,
      startAt: shift.startAt,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(
      and(
        eq(term.published, true),
        eq(shift.canceled, false),
        gt(shift.startAt, instantToJSDate(now)),
        lte(shift.startAt, instantToJSDate(deadline)),
        notExists(
          db
            .select({ eventKey: notificationEvent.eventKey })
            .from(notificationEvent)
            .where(
              eq(
                notificationEvent.eventKey,
                sql`'shift-reminder-' || ${shift.id}::text`,
              ),
            ),
        ),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    startAt: jsDateToInstant(row.startAt),
  }));
}

export async function findDueShiftNoCheckins(
  db: Drizzle | Transaction,
  {
    earliest,
    deadline,
  }: { earliest: Temporal.Instant; deadline: Temporal.Instant },
) {
  const rows = await db
    .select({
      id: shift.id,
      endAt: shift.endAt,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(
      and(
        eq(term.published, true),
        eq(shift.canceled, false),
        gt(shift.endAt, instantToJSDate(earliest)),
        lte(shift.endAt, instantToJSDate(deadline)),
        notExists(
          db
            .select({ eventKey: notificationEvent.eventKey })
            .from(notificationEvent)
            .where(
              eq(
                notificationEvent.eventKey,
                sql`'shift-no-checkin-' || ${shift.id}::text`,
              ),
            ),
        ),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    endAt: jsDateToInstant(row.endAt),
  }));
}
