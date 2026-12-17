import { and, eq, inArray } from "drizzle-orm";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import {
  instructorToSchedule,
  schedule,
  scheduleAssignmentRevision,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import { user } from "@/server/db/schema/user";
import type { UserRecipient } from "./userQueries";

async function getScheduleIdsForClass(
  db: Drizzle | Transaction,
  classId: string,
): Promise<string[]> {
  const schedules = await db
    .select({ id: schedule.id })
    .from(schedule)
    .where(eq(schedule.courseId, classId));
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
  const scheduleIds = await getScheduleIdsForClass(db, classId);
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
 * Lock term -> course -> schedule -> schedule_assignment_revision with FOR SHARE
 * and inspect the volunteer's current schedule assignment.
 */
export async function lockScheduleAssignmentForShare(
  tx: Transaction,
  scheduleId: string,
  volunteerUserId: string,
) {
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
    .for("share");

  const [revision] = await tx
    .select({ version: scheduleAssignmentRevision.version })
    .from(scheduleAssignmentRevision)
    .where(
      and(
        eq(scheduleAssignmentRevision.scheduleId, scheduleId),
        eq(scheduleAssignmentRevision.volunteerUserId, volunteerUserId),
      ),
    )
    .for("share");

  const [assignment] = await tx
    .select({ volunteerUserId: volunteerToSchedule.volunteerUserId })
    .from(volunteerToSchedule)
    .where(
      and(
        eq(volunteerToSchedule.scheduleId, scheduleId),
        eq(volunteerToSchedule.volunteerUserId, volunteerUserId),
      ),
    )
    .limit(1);

  return {
    details,
    revisionVersion: revision?.version,
    isAssigned: Boolean(assignment),
  };
}
