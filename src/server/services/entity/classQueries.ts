import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  sql,
  and,
  eq,
  inArray,
  gte,
  isNull,
  or,
  exists,
  not,
} from "drizzle-orm";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import {
  instructorToSchedule,
  schedule,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import { shift } from "@/server/db/schema/shift";
import { user } from "@/server/db/schema/user";
import type { UserRecipient } from "./userQueries";

// A stop can leave no live occurrences even when its cutoff is still weeks away.
export function hasRemainingSchedule(db: Drizzle | Transaction) {
  const today = Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString();
  return and(
    exists(
      db
        .select({ id: course.id })
        .from(course)
        .innerJoin(term, eq(course.termId, term.id))
        .where(
          and(
            eq(course.id, schedule.courseId),
            sql`coalesce(${schedule.effectiveEnd}, ${term.endDate}) >= ${today}::date`,
          ),
        ),
    ),
    or(
      isNull(schedule.endedFrom),
      exists(
        db
          .select({ id: shift.id })
          .from(shift)
          .where(
            and(
              eq(shift.scheduleId, schedule.id),
              not(shift.canceled),
              gte(shift.date, today),
            ),
          ),
      ),
    ),
  );
}

async function getScheduleIdsForClass(
  db: Drizzle | Transaction,
  classId: string,
): Promise<string[]> {
  const schedules = await db
    .select({ id: schedule.id })
    .from(schedule)
    .where(and(eq(schedule.courseId, classId), hasRemainingSchedule(db)));
  return schedules.map((s) => s.id);
}

/**
 * Get active instructor user IDs for all schedules of a class.
 */
export async function getClassInstructorUserIds(
  db: Drizzle | Transaction,
  classId: string,
): Promise<string[]> {
  const scheduleIds = await getScheduleIdsForClass(db, classId);
  if (scheduleIds.length === 0) return [];

  const instructors = await db
    .select({ userId: instructorToSchedule.instructorUserId })
    .from(instructorToSchedule)
    .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
    .where(
      and(
        inArray(instructorToSchedule.scheduleId, scheduleIds),
        eq(user.status, UserStatus.active),
      ),
    );

  return [...new Set(instructors.map((i) => i.userId))];
}

/**
 * Get active volunteers and instructors across all schedules of a class.
 */
export async function getClassNotificationRecipients(
  db: Drizzle | Transaction,
  classId: string,
): Promise<UserRecipient[]> {
  return getScheduleStaffRecipients(
    db,
    await getScheduleIdsForClass(db, classId),
  );
}

export async function getScheduleStaffRecipients(
  db: Drizzle | Transaction,
  scheduleIds: string[],
): Promise<UserRecipient[]> {
  if (scheduleIds.length === 0) return [];

  const volunteers = await db
    .select({ userId: user.id, email: user.email })
    .from(volunteerToSchedule)
    .innerJoin(user, eq(user.id, volunteerToSchedule.volunteerUserId))
    .where(
      and(
        inArray(volunteerToSchedule.scheduleId, scheduleIds),
        eq(user.status, UserStatus.active),
      ),
    );

  const instructors = await db
    .select({ userId: user.id, email: user.email })
    .from(instructorToSchedule)
    .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
    .where(
      and(
        inArray(instructorToSchedule.scheduleId, scheduleIds),
        eq(user.status, UserStatus.active),
      ),
    );

  const seen = new Set<string>();
  return [...volunteers, ...instructors].filter((recipient) => {
    if (seen.has(recipient.userId)) return false;
    seen.add(recipient.userId);
    return true;
  });
}

export async function isClassImageReferenced(
  db: Drizzle | Transaction,
  imageKey: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: course.id })
    .from(course)
    .where(eq(course.image, imageKey))
    .limit(1);
  return row !== undefined;
}

/**
 * Lock term -> course -> schedule with FOR SHARE and inspect the recipient's
 * current schedule assignment.
 */
export async function lockScheduleAssignmentForShare(
  tx: Transaction,
  scheduleId: string,
  userId: string,
  { includeEnded = false, instructor = false } = {},
) {
  // Explicit statements keep lock order independent of the query plan.
  const [owner] = await tx
    .select({ termId: course.termId, courseId: course.id })
    .from(schedule)
    .innerJoin(course, eq(course.id, schedule.courseId))
    .where(eq(schedule.id, scheduleId));
  if (!owner) return { details: undefined, isAssigned: false };
  await tx
    .select({ id: term.id })
    .from(term)
    .where(eq(term.id, owner.termId))
    .for("share");
  await tx
    .select({ id: course.id })
    .from(course)
    .where(eq(course.id, owner.courseId))
    .for("share");
  const [details] = await tx
    .select({
      className: course.name,
      classPublished: course.published,
      termPublished: term.published,
      rrule: schedule.rrule,
      durationMinutes: schedule.durationMinutes,
    })
    .from(term)
    .innerJoin(course, eq(course.termId, term.id))
    .innerJoin(schedule, eq(schedule.courseId, course.id))
    .where(
      and(
        eq(schedule.id, scheduleId),
        includeEnded ? undefined : hasRemainingSchedule(tx),
      ),
    )
    .for("share", { of: schedule });

  const roster = instructor ? instructorToSchedule : volunteerToSchedule;
  const member = instructor
    ? instructorToSchedule.instructorUserId
    : volunteerToSchedule.volunteerUserId;
  const [assignment] = await tx
    .select({ userId: member })
    .from(roster)
    .where(and(eq(roster.scheduleId, scheduleId), eq(member, userId)))
    .limit(1);

  return {
    details,
    isAssigned: Boolean(assignment),
  };
}
