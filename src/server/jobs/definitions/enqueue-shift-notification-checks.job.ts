import {
  findDueShiftNoCheckins,
  findDueShiftReminders,
} from "@/server/services/entity/shiftQueries";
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
    const dueReminderShifts = await findDueShiftReminders(db, {
      now,
      deadline: reminderDeadline,
    });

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
    const dueNoCheckinShifts = await findDueShiftNoCheckins(db, {
      earliest: noCheckinEarliest,
      deadline: noCheckinDeadline,
    });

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
