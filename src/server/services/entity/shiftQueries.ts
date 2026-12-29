import {
  aliasedTable,
  and,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  lte,
  notExists,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { CoverageStatus } from "@/models/api/coverage";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { type Role, UserStatus } from "@/models/interfaces";
import type { Shift } from "@/models/shift";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import { notificationEvent } from "@/server/db/schema/notification";
import { volunteerToSchedule } from "@/server/db/schema/schedule";
import {
  coverageRequest,
  instructorToShift,
  shift,
  shiftAttendance,
  volunteerToShift,
} from "@/server/db/schema/shift";
import { user } from "@/server/db/schema/user";
import { userRecipientColumns } from "./userQueries";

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
      endAt: shift.endAt,
      canceled: shift.canceled,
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
 * Whether a volunteer is responsible for a shift. They are covering it, or they
 * were planned for it and nobody has taken their place. ShiftService applies
 * the same rule to rows it has already loaded.
 *
 * Only for live shifts. Cancelling one also marks its accepted coverage as
 * cancelled, which this ignores.
 */
export function isOnEffectiveRoster(
  db: Drizzle | Transaction,
  shiftId: string | SQLWrapper,
  volunteerUserId: string | SQLWrapper,
): SQL<unknown> {
  const planned = aliasedTable(volunteerToShift, "roster_planned");
  const incoming = aliasedTable(coverageRequest, "roster_incoming");
  const outgoing = aliasedTable(coverageRequest, "roster_outgoing");
  return or(
    exists(
      db
        .select({ one: sql`1` })
        .from(incoming)
        .where(
          and(
            eq(incoming.shiftId, shiftId),
            eq(incoming.coveredByVolunteerUserId, volunteerUserId),
            eq(incoming.status, CoverageStatus.resolved),
          ),
        ),
    ),
    and(
      exists(
        db
          .select({ one: sql`1` })
          .from(planned)
          .where(
            and(
              eq(planned.shiftId, shiftId),
              eq(planned.volunteerUserId, volunteerUserId),
            ),
          ),
      ),
      notExists(
        db
          .select({ one: sql`1` })
          .from(outgoing)
          .where(
            and(
              eq(outgoing.shiftId, shiftId),
              eq(outgoing.requestingVolunteerUserId, volunteerUserId),
              eq(outgoing.status, CoverageStatus.resolved),
              isNotNull(outgoing.coveredByVolunteerUserId),
            ),
          ),
      ),
    ),
  )!;
}

export async function getEffectiveShiftVolunteers(
  db: Drizzle | Transaction,
  shiftId: string,
  { activeOnly = true } = {},
) {
  const volunteers = await db
    .select({
      ...userRecipientColumns,
      name: user.name,
      lastName: user.lastName,
    })
    .from(user)
    .where(
      and(
        // Start from the few people linked to the shift, not every user.
        inArray(
          user.id,
          union(
            db
              .select({ id: volunteerToShift.volunteerUserId })
              .from(volunteerToShift)
              .where(eq(volunteerToShift.shiftId, shiftId)),
            db
              .select({
                id: sql<string>`${coverageRequest.coveredByVolunteerUserId}`,
              })
              .from(coverageRequest)
              .where(eq(coverageRequest.shiftId, shiftId)),
          ),
        ),
        isOnEffectiveRoster(db, shiftId, user.id),
        activeOnly ? eq(user.status, UserStatus.active) : undefined,
      ),
    );
  return volunteers.map(({ name, lastName, ...recipient }) => ({
    ...recipient,
    name: `${name} ${lastName}`,
  }));
}

/**
 * The volunteers on these shifts who aren't on the schedule. They are covering
 * a shift, or an early check-in kept them on it. Emails about the schedule
 * don't reach them.
 */
export async function getScheduleGuests(
  db: Drizzle | Transaction,
  shiftIds: string[],
) {
  return db
    .select({
      shiftId: shift.id,
      volunteerUserId: user.id,
      className: course.name,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .innerJoin(
      user,
      inArray(
        user.id,
        union(
          db
            .select({ id: volunteerToShift.volunteerUserId })
            .from(volunteerToShift)
            .where(inArray(volunteerToShift.shiftId, shiftIds)),
          db
            .select({
              id: sql<string>`${coverageRequest.coveredByVolunteerUserId}`,
            })
            .from(coverageRequest)
            .where(inArray(coverageRequest.shiftId, shiftIds)),
        ),
      ),
    )
    .where(
      and(
        inArray(shift.id, shiftIds),
        eq(term.published, true),
        isOnEffectiveRoster(db, shift.id, user.id),
        notExists(
          db
            .select({ one: sql`1` })
            .from(volunteerToSchedule)
            .where(
              and(
                eq(volunteerToSchedule.scheduleId, shift.scheduleId),
                eq(volunteerToSchedule.volunteerUserId, user.id),
              ),
            ),
        ),
      ),
    );
}

export async function getMissingShiftVolunteerNames(
  db: Drizzle | Transaction,
  shiftId: string,
): Promise<string[]> {
  const roster = await getEffectiveShiftVolunteers(db, shiftId);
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
  const volunteers = await getEffectiveShiftVolunteers(db, shiftId);
  const instructors = await db
    .select(userRecipientColumns)
    .from(instructorToShift)
    .innerJoin(user, eq(user.id, instructorToShift.instructorUserId))
    .where(
      and(
        eq(instructorToShift.shiftId, shiftId),
        eq(user.status, UserStatus.active),
      ),
    );
  return [...volunteers, ...instructors];
}

/**
 * Identifies one reminder. A schedule change can move a shift after its
 * reminder went out, and the new time deserves another.
 */
export function shiftReminderKey(shiftId: string, startAt: Temporal.Instant) {
  return `shift-reminder-${shiftId}-${Math.floor(startAt.epochMilliseconds / 1000)}`;
}
// Matches shiftReminderKey for the stored start.
const dueReminderKey = sql`'shift-reminder-' || ${shift.id}::text || '-' || floor(extract(epoch from ${shift.startAt}))::bigint::text`;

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
            .where(eq(notificationEvent.eventKey, dueReminderKey)),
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
