import {
  findDueShiftNoCheckins,
  findDueShiftReminders,
} from "@/server/services/entity/shiftQueries";
import type { RegisteredJob } from "../types";

export const SHIFT_REMINDER_LEAD = Temporal.Duration.from({ hours: 1 });
export const SHIFT_CHECK_HORIZON = Temporal.Duration.from({ minutes: 15 });
export const SHIFT_NO_CHECKIN_LOOKBACK = Temporal.Duration.from({ hours: 2 });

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
    const now = Temporal.Now.instant();

    const reminderDeadline = now
      .add(SHIFT_REMINDER_LEAD)
      .add(SHIFT_CHECK_HORIZON);
    const dueReminderShifts = await findDueShiftReminders(db, {
      now,
      deadline: reminderDeadline,
    });

    for (const row of dueReminderShifts) {
      const reminderAt = row.startAt.subtract(SHIFT_REMINDER_LEAD);
      await jobService.run(
        "jobs.check-shift-notifications",
        {
          shiftId: row.id,
          checkType: "reminder",
          startAt: row.startAt.toString(),
        },
        {
          ...(Temporal.Instant.compare(reminderAt, now) > 0
            ? { startAfter: reminderAt }
            : {}),
          singletonKey: `reminder:${row.id}:${row.startAt.toString()}`,
          singletonSeconds: SHIFT_CHECK_HORIZON.total({ unit: "seconds" }),
        },
      );
    }

    const noCheckinEarliest = now.subtract(SHIFT_NO_CHECKIN_LOOKBACK);
    const noCheckinDeadline = now.add(SHIFT_CHECK_HORIZON);
    const dueNoCheckinShifts = await findDueShiftNoCheckins(db, {
      earliest: noCheckinEarliest,
      deadline: noCheckinDeadline,
    });

    for (const row of dueNoCheckinShifts) {
      await jobService.run(
        "jobs.check-shift-notifications",
        {
          shiftId: row.id,
          checkType: "no-checkin",
          endAt: row.endAt.toString(),
        },
        {
          ...(Temporal.Instant.compare(row.endAt, now) > 0
            ? { startAfter: row.endAt }
            : {}),
          idempotencyKey: `no-checkin:${row.id}:${row.endAt.toString()}`,
        },
      );
    }
  },
};
