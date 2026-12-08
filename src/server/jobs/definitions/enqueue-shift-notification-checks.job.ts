import { and, eq, gt, lte, notExists, sql } from "drizzle-orm";
import { course, term } from "@/server/db/schema/course";
import { notificationEvent } from "@/server/db/schema/notification";
import { shift } from "@/server/db/schema/shift";
import type { RegisteredJob } from "../types";

export const SHIFT_REMINDER_LEAD_MS = 60 * 60 * 1000;
export const SHIFT_CHECK_HORIZON_MS = 15 * 60 * 1000;
export const SHIFT_NO_CHECKIN_LOOKBACK_MS = 2 * 60 * 60 * 1000;

export const enqueueShiftNotificationChecksJob: RegisteredJob<
  Record<string, never>
> = {
  name: "jobs.enqueue-shift-notification-checks",
  retryOpts: {
    retryLimit: 2,
    retryDelay: 30,
    retryBackoff: true,
  },
  startup: {
    cron: "*/5 * * * *",
    data: {},
  },
  handler: async (_payload, { cradle }) => {
    const { db, jobService } = cradle;
    const now = new Date();

    const reminderDeadline = new Date(
      now.getTime() + SHIFT_REMINDER_LEAD_MS + SHIFT_CHECK_HORIZON_MS,
    );
    const dueReminderShifts = await db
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
          gt(shift.startAt, now),
          lte(shift.startAt, reminderDeadline),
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

    for (const row of dueReminderShifts) {
      const reminderAt = new Date(
        row.startAt.getTime() - SHIFT_REMINDER_LEAD_MS,
      );
      await jobService.run(
        "jobs.check-shift-notifications",
        { shiftId: row.id, checkType: "reminder" },
        {
          ...(reminderAt > now ? { startAfter: reminderAt } : {}),
          idempotencyKey: `reminder:${row.id}`,
        },
      );
    }

    const noCheckinEarliest = new Date(
      now.getTime() - SHIFT_NO_CHECKIN_LOOKBACK_MS,
    );
    const noCheckinDeadline = new Date(now.getTime() + SHIFT_CHECK_HORIZON_MS);
    const dueNoCheckinShifts = await db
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
          gt(shift.endAt, noCheckinEarliest),
          lte(shift.endAt, noCheckinDeadline),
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

    for (const row of dueNoCheckinShifts) {
      await jobService.run(
        "jobs.check-shift-notifications",
        { shiftId: row.id, checkType: "no-checkin" },
        {
          ...(row.endAt > now ? { startAfter: row.endAt } : {}),
          idempotencyKey: `no-checkin:${row.id}`,
        },
      );
    }
  },
};
