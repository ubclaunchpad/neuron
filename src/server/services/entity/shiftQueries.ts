import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  lte,
  notExists,
  sql,
  type SQL,
} from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { type Role, UserStatus } from "@/models/interfaces";
import type { Shift } from "@/models/shift";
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

type VisibilityViewer = { role?: Role | null } | undefined;

export function canEditClasses(viewer: VisibilityViewer): boolean {
  if (!viewer?.role) return false;
  return hasPermission({
    role: viewer.role,
    permission: { classes: ["update"] },
  });
}

export function canViewUnpublishedTerms(viewer: VisibilityViewer): boolean {
  if (!viewer?.role) return false;
  return hasPermission({
    role: viewer.role,
    permission: { terms: ["view-unpublished"] },
  });
}

export function publishedVisibilityConditions(
  viewer: VisibilityViewer,
  { publishedOnly = false }: { publishedOnly?: boolean } = {},
): SQL<unknown>[] {
  const conditions: SQL<unknown>[] = [];
  if (publishedOnly || !canViewUnpublishedTerms(viewer)) {
    conditions.push(eq(term.published, true));
  }
  if (publishedOnly || !canEditClasses(viewer)) {
    conditions.push(eq(course.published, true));
  }
  return conditions;
}

export function isCourseAndTermVisible(
  viewer: VisibilityViewer,
  flags: { termPublished: boolean; coursePublished: boolean },
): boolean {
  return (
    (flags.termPublished || canViewUnpublishedTerms(viewer)) &&
    (flags.coursePublished || canEditClasses(viewer))
  );
}

export function isOnShiftRoster(
  shiftModel: Pick<Shift, "volunteers" | "instructors">,
  viewerId: string,
): boolean {
  return (
    shiftModel.volunteers.some((v) => v.id === viewerId) ||
    shiftModel.instructors.some((i) => i.id === viewerId)
  );
}

export function canViewShiftRoster(
  shiftModel: Pick<Shift, "volunteers" | "instructors">,
  viewer: { id: string; role: Role },
): boolean {
  return (
    hasPermission({
      role: viewer.role,
      permission: { shifts: ["view-all"] },
    }) || isOnShiftRoster(shiftModel, viewer.id)
  );
}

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
    .where(and(eq(shift.id, shiftId), eq(course.published, true)))
    .for("share", { of: shift });
  return row;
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
  return db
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
        eq(course.published, true),
        eq(shift.canceled, false),
        gt(shift.startAt, now),
        lte(shift.startAt, deadline),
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
}

export async function findDueShiftNoCheckins(
  db: Drizzle | Transaction,
  {
    earliest,
    deadline,
  }: { earliest: Temporal.Instant; deadline: Temporal.Instant },
) {
  return db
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
        eq(course.published, true),
        eq(shift.canceled, false),
        gt(shift.endAt, earliest),
        lte(shift.endAt, deadline),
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
}
