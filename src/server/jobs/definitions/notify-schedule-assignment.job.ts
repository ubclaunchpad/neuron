import {
  formatDate,
  formatDateRange,
  formatShortDate,
} from "@/lib/date-format";
import { and, eq, gt, inArray, not, sql } from "drizzle-orm";
import { shift } from "@/server/db/schema";
import {
  buildScheduleRuleFromRRule,
  scheduleTimeZone,
} from "@/server/services/entity/scheduleRule";
import { z } from "zod";
import { timeZoneLabel } from "@/lib/time-zone";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";

import { UserStatus } from "@/models/interfaces";
import { renderScheduleAssignment } from "@/server/emails/templates/schedule-assignment";
import { lockScheduleAssignmentForShare } from "@/server/services/entity/classQueries";
import { lockUserForShare } from "@/server/services/entity/userQueries";
import type { RegisteredJob } from "../types";

export const NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME =
  "jobs.notify-schedule-assignment" as const;

const assignmentChange = z
  .object({
    scheduleId: z.uuid(),
    addedDates: z.array(z.iso.date()).optional(),
    change: z.enum(["added", "removed", "changed"]),
    removedFrom: z.iso.date().optional(),
    changedFrom: z.iso.date().optional(),
    displacedDates: z.array(z.iso.date()).optional(),
    /** The previous schedule's zone. Displaced dates and `removedFrom` are in it. */
    displacedTimeZone: z.string().optional(),
  })
  .and(
    z.union([
      z.object({ volunteerUserId: z.uuid() }),
      z.object({ instructorUserId: z.uuid() }),
    ]),
  );
export type ScheduleAssignmentChange = z.infer<typeof assignmentChange>;

export const notifyScheduleAssignmentJob: RegisteredJob<ScheduleAssignmentChange> =
  {
    name: NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
    retryOpts: { retryLimit: 3, retryDelay: 30, retryBackoff: true },
    async handler(payload, { cradle }) {
      const parsed = assignmentChange.parse(payload);
      const userId =
        "instructorUserId" in parsed
          ? parsed.instructorUserId
          : parsed.volunteerUserId;
      // A later change can invalidate the assignment but never the cancellations
      // it was carrying. The old roster was excluded from the summary.
      const hasCancellations = !!parsed.displacedDates?.length;
      const delivery = await cradle.db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        // Lock term -> course -> schedule -> user, matching class saves and
        // cascading term deletion. Release these locks before rendering and
        // contacting SMTP.
        const { details, isAssigned } = await lockScheduleAssignmentForShare(
          tx,
          parsed.scheduleId,
          userId,
          {
            includeEnded: parsed.change === "removed" || hasCancellations,
            instructor: "instructorUserId" in parsed,
          },
        );
        const recipient = await lockUserForShare(tx, userId);
        if (
          !details?.classPublished ||
          !details.termPublished ||
          recipient?.status !== UserStatus.active ||
          (!hasCancellations && (parsed.change !== "removed") !== isAssigned)
        ) {
          return null;
        }
        // Describe only the remaining dates that
        // survived the cutoff, both calendars and independent cancellations.
        const dates = (
          await tx
            .select({ date: shift.date })
            .from(shift)
            .where(
              and(
                eq(shift.scheduleId, parsed.scheduleId),
                not(shift.canceled),
                gt(shift.startAt, Temporal.Now.instant()),
                parsed.addedDates && inArray(shift.date, parsed.addedDates),
              ),
            )
            .orderBy(shift.date)
        ).map((row) => row.date);
        if (!dates.length && parsed.change !== "removed" && !hasCancellations)
          return null;
        return {
          dates: isAssigned || parsed.change === "removed" ? dates : [],
          to: recipient.email,
          volunteerName: recipient.name,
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
        scheduleDescription: parsed.removedFrom
          ? `Your assignment ends before ${formatDate(Temporal.PlainDate.from(parsed.removedFrom))} (${timeZoneLabel(parsed.displacedTimeZone ?? scheduleTimeZone(delivery.rrule))}). Earlier shifts are unchanged.`
          : !delivery.dates.length
            ? "Check your current schedule for any later changes."
            : describeSchedule(
                delivery.rrule,
                delivery.durationMinutes,
                delivery.dates,
                !!parsed.addedDates,
              ),
        changedFrom:
          parsed.changedFrom &&
          formatDate(Temporal.PlainDate.from(parsed.changedFrom)),
        cancelledDates: parsed.displacedDates?.map((date) =>
          formatShortDate(Temporal.PlainDate.from(date)),
        ),
        cancelledTimeZone:
          parsed.displacedTimeZone && timeZoneLabel(parsed.displacedTimeZone),
        scheduleUrl: new URL(
          "/schedule",
          cradle.env.NEURON_BASE_URL,
        ).toString(),
        change: delivery.change,
      });
      const subject =
        delivery.change === "changed"
          ? `Schedule changed: ${delivery.className}`
          : delivery.change === "added"
            ? `New schedule assignment: ${delivery.className}`
            : `Schedule assignment removed: ${delivery.className}`;

      await cradle.emailService.send(delivery.to, subject, text, html);
    },
  };

function describeSchedule(
  rruleString: string,
  durationMinutes: number,
  dates: string[],
  addedDates: boolean,
) {
  const rule = buildScheduleRuleFromRRule(rruleString);
  if (rule.type === "single") rule.extraDates = dates;
  const startTime = Temporal.PlainTime.from(rule.localStartTime);
  const endTime = startTime.add({ minutes: durationMinutes });
  const time = `${formatTimeRange(rule.localStartTime, endTime.toString())} ${timeZoneLabel(rule.tzid)}`;
  if (addedDates) {
    const days = dates
      .map((d) => formatShortDate(Temporal.PlainDate.from(d)))
      .join("; ");
    return `New shifts: ${days}, ${time}`;
  }
  const period =
    rule.type === "single"
      ? ""
      : ` (${formatDateRange(Temporal.PlainDate.from(dates[0]!), Temporal.PlainDate.from(dates.at(-1)!))})`;
  return `${formatScheduleRecurrence(rule)}, ${time}${period}`;
}
