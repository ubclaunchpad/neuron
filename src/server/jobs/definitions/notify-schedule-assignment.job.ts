import { sql } from "drizzle-orm";
import { RRuleTemporal } from "rrule-temporal";
import { z } from "zod";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";
import type { Weekday } from "@/models/api/schedule";
import { UserStatus } from "@/models/interfaces";
import { renderScheduleAssignment } from "@/server/emails/templates/schedule-assignment";
import { lockScheduleAssignmentForShare } from "@/server/services/entity/classQueries";
import { lockUserForShare } from "@/server/services/entity/userQueries";
import type { RegisteredJob } from "../types";

export const NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME =
  "jobs.notify-schedule-assignment" as const;

const assignmentChange = z.object({
  scheduleId: z.uuid(),
  volunteerUserId: z.uuid(),
  change: z.enum(["added", "removed"]),
  version: z.int().positive(),
});
export type ScheduleAssignmentChange = z.infer<typeof assignmentChange>;

export const notifyScheduleAssignmentJob: RegisteredJob<ScheduleAssignmentChange> =
  {
    name: NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
    retryOpts: { retryLimit: 3, retryDelay: 30, retryBackoff: true },
    async handler(payload, { cradle }) {
      const parsed = assignmentChange.parse(payload);
      const delivery = await cradle.db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        // Lock term -> course -> schedule -> schedule_assignment_revision -> user,
        // matching class saves and cascading term deletion. Release these locks
        // before rendering and contacting SMTP.
        const { details, revisionVersion, isAssigned } =
          await lockScheduleAssignmentForShare(
            tx,
            parsed.scheduleId,
            parsed.volunteerUserId,
          );
        const volunteer = await lockUserForShare(tx, parsed.volunteerUserId);
        if (
          !details?.classPublished ||
          !details.termPublished ||
          revisionVersion !== parsed.version ||
          volunteer?.status !== UserStatus.active ||
          (parsed.change === "added") !== isAssigned
        ) {
          return null;
        }
        return {
          to: volunteer.email,
          volunteerName: volunteer.name,
          className: details.className,
          rrule: details.rrule,
          durationMinutes: details.durationMinutes,
          change: parsed.change,
        };
      });
      if (!delivery) return;

      const { html, text } = await renderScheduleAssignment({
        volunteerName: delivery.volunteerName,
        className: delivery.className,
        scheduleDescription: describeSchedule(
          delivery.rrule,
          delivery.durationMinutes,
        ),
        scheduleUrl: new URL(
          "/schedule",
          cradle.env.NEURON_BASE_URL,
        ).toString(),
        change: delivery.change,
      });
      const subject =
        delivery.change === "added"
          ? `New schedule assignment: ${delivery.className}`
          : `Schedule assignment removed: ${delivery.className}`;

      await cradle.emailService.send(delivery.to, subject, text, html);
    },
  };

function describeSchedule(rruleString: string, durationMinutes: number) {
  const options = new RRuleTemporal({ rruleString }).options();
  const startTime = new Temporal.PlainTime(
    options.byHour?.[0] ?? 0,
    options.byMinute?.[0] ?? 0,
    options.bySecond?.[0] ?? 0,
  );
  const endTime = startTime.add({ minutes: durationMinutes });

  const recurrence = (() => {
    switch (options.freq) {
      case "WEEKLY":
        return formatScheduleRecurrence({
          type: "weekly",
          weekday: (options.byDay?.[0] ?? "SU") as Weekday,
          interval: options.interval ?? 1,
        });
      case "MONTHLY":
        return formatScheduleRecurrence({
          type: "monthly",
          weekday: (options.byDay?.[0] ?? "SU") as Weekday,
          nth: options.bySetPos?.[0] ?? 1,
        });
      case "YEARLY":
        return formatScheduleRecurrence({
          type: "single",
          extraDates:
            options.rDate?.map((date) => date.toPlainDate().toString()) ?? [],
        });
      default:
        return "Scheduled class";
    }
  })();

  return `${recurrence}, ${formatTimeRange(startTime.toString(), endTime.toString())}`;
}
