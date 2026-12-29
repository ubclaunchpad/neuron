import {
  formatDate,
  formatDateRange,
  formatShortDate,
} from "@/lib/date-format";
import { and, eq, gt, gte, inArray, not, sql } from "drizzle-orm";
import { shift } from "@/server/db/schema";
import { localTime } from "@/server/services/entity/scheduleEdit";
import { buildScheduleRuleFromRRule } from "@/server/services/entity/scheduleRule";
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
    // The first day of a new time.
    changedFrom: z.iso.date().optional(),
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
            includeEnded: parsed.change === "removed",
            instructor: "instructorUserId" in parsed,
          },
        );
        const recipient = await lockUserForShare(tx, userId);
        if (
          !details?.classPublished ||
          !details.termPublished ||
          recipient?.status !== UserStatus.active ||
          (parsed.change !== "removed") !== isAssigned
        ) {
          return null;
        }
        // Describe the shifts themselves. A later edit can move or cancel them
        // before this is sent.
        const meetings = await tx
          .select({
            date: shift.date,
            startAt: shift.startAt,
            endAt: shift.endAt,
          })
          .from(shift)
          .where(
            and(
              eq(shift.scheduleId, parsed.scheduleId),
              not(shift.canceled),
              gt(shift.startAt, Temporal.Now.instant()),
              parsed.changedFrom
                ? gte(shift.date, parsed.changedFrom)
                : undefined,
              parsed.addedDates && inArray(shift.date, parsed.addedDates),
            ),
          )
          .orderBy(shift.date);
        if (!meetings.length && parsed.change !== "removed") return null;
        return {
          meetings,
          to: recipient.email,
          volunteerName: recipient.name,
          className: details.className,
          rrule: details.rrule,
          change: parsed.change,
        };
      });
      if (!delivery) return;

      const { html, text } = await renderScheduleAssignment({
        volunteerName: delivery.volunteerName,
        className: delivery.className,
        scheduleDescription: delivery.meetings.length
          ? describeSchedule(
              delivery.rrule,
              delivery.meetings,
              !!parsed.addedDates,
            )
          : ["Check your current schedule for any later changes."],
        // The first shift that moved can have been cancelled since.
        changedFrom:
          parsed.changedFrom &&
          delivery.meetings[0] &&
          formatDate(Temporal.PlainDate.from(delivery.meetings[0].date)),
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

/** One line for each stretch of shifts at the same time of day. */
function describeSchedule(
  rrule: string,
  meetings: {
    date: string;
    startAt: Temporal.Instant;
    endAt: Temporal.Instant;
  }[],
  addedDates: boolean,
) {
  const rule = buildScheduleRuleFromRRule(rrule);
  const stretches: { range: string; dates: string[] }[] = [];
  for (const { date, startAt, endAt } of meetings) {
    const range = formatTimeRange(
      localTime(startAt, rule.tzid).toString(),
      localTime(endAt, rule.tzid).toString(),
    );
    const current = stretches.at(-1);
    if (current?.range === range) current.dates.push(date);
    else stretches.push({ range, dates: [date] });
  }
  return stretches.map(({ range, dates }) => {
    const time = `${range} ${timeZoneLabel(rule.tzid)}`;
    if (addedDates) {
      const days = dates
        .map((d) => formatShortDate(Temporal.PlainDate.from(d)))
        .join("; ");
      return `New shifts: ${days}, ${time}`;
    }
    if (rule.type === "single")
      return `${formatScheduleRecurrence({ ...rule, extraDates: dates })}, ${time}`;
    const period = formatDateRange(
      Temporal.PlainDate.from(dates[0]!),
      Temporal.PlainDate.from(dates.at(-1)!),
    );
    return `${formatScheduleRecurrence(rule)}, ${time} (${period})`;
  });
}
