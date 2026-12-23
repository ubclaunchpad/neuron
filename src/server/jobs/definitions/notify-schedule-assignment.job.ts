import { sql } from "drizzle-orm";
import { buildScheduleRuleFromRRule } from "@/server/services/entity/scheduleRule";
import { z } from "zod";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";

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
        // Lock term -> course -> schedule -> user, matching class saves and
        // cascading term deletion. Release these locks before rendering and
        // contacting SMTP.
        const { details, isAssigned } = await lockScheduleAssignmentForShare(
          tx,
          parsed.scheduleId,
          parsed.volunteerUserId,
        );
        const volunteer = await lockUserForShare(tx, parsed.volunteerUserId);
        if (
          !details?.classPublished ||
          !details.termPublished ||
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
  const rule = buildScheduleRuleFromRRule(rruleString);
  const startTime = Temporal.PlainTime.from(rule.localStartTime);
  const endTime = startTime.add({ minutes: durationMinutes });
  return `${formatScheduleRecurrence(rule)}, ${formatTimeRange(rule.localStartTime, endTime.toString())}`;
}
