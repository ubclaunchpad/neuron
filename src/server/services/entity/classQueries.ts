import {
  and,
  eq,
  inArray,
  isNotNull,
  max,
  not,
  sql,
  type SQL,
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
import { scheduleTimeZone } from "./scheduleRule";
import { userRecipientColumns, type UserRecipient } from "./userQueries";

/**
 * The schedules matching `where` that haven't ended, going by today in each
 * schedule's own zone. A stop can leave no live meetings even when its cutoff is
 * still weeks away.
 */
export async function getRemainingScheduleIds(
  db: Drizzle | Transaction,
  where: SQL,
): Promise<string[]> {
  const rows = await db
    .select({
      id: schedule.id,
      rrule: schedule.rrule,
      endedFrom: schedule.endedFrom,
      end: sql<string>`coalesce(${schedule.effectiveEnd}, ${term.endDate})`,
      lastMeeting: max(shift.date),
    })
    .from(schedule)
    .innerJoin(course, eq(course.id, schedule.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .leftJoin(
      shift,
      and(
        isNotNull(schedule.endedFrom),
        eq(shift.scheduleId, schedule.id),
        not(shift.canceled),
      ),
    )
    .where(where)
    .groupBy(schedule.id, term.id);
  return rows
    .filter(({ rrule, endedFrom, end, lastMeeting }) => {
      const today = Temporal.Now.plainDateISO(
        scheduleTimeZone(rrule),
      ).toString();
      return (
        end >= today &&
        (!endedFrom || (lastMeeting !== null && lastMeeting >= today))
      );
    })
    .map(({ id }) => id);
}

/**
 * Get active instructor user IDs for all schedules of a class.
 */
export async function getClassInstructorUserIds(
  db: Drizzle | Transaction,
  classId: string,
): Promise<string[]> {
  const scheduleIds = await getRemainingScheduleIds(
    db,
    eq(schedule.courseId, classId),
  );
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
    await getRemainingScheduleIds(db, eq(schedule.courseId, classId)),
  );
}

export async function getScheduleStaffRecipients(
  db: Drizzle | Transaction,
  scheduleIds: string[],
): Promise<UserRecipient[]> {
  if (scheduleIds.length === 0) return [];

  const volunteers = await db
    .select(userRecipientColumns)
    .from(volunteerToSchedule)
    .innerJoin(user, eq(user.id, volunteerToSchedule.volunteerUserId))
    .where(
      and(
        inArray(volunteerToSchedule.scheduleId, scheduleIds),
        eq(user.status, UserStatus.active),
      ),
    );

  const instructors = await db
    .select(userRecipientColumns)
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
    .where(eq(schedule.id, scheduleId))
    .for("share", { of: schedule });
  const remains =
    includeEnded ||
    (await getRemainingScheduleIds(tx, eq(schedule.id, scheduleId))).length > 0;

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
    details: remains ? details : undefined,
    isAssigned: Boolean(assignment),
  };
}
