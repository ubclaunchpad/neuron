import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatDate, formatShortDate, formatTime } from "@/lib/date-format";
import { timeZoneLabel } from "@/lib/time-zone";
import { renderScheduleChanged } from "@/server/emails/templates/schedule-changed";
import type { NotificationTypeDefinition } from "./types";
import { renderShiftCancelled } from "@/server/emails/templates/shift-cancelled";
import { renderCoverageRequested } from "@/server/emails/templates/coverage-requested";
import { renderCoverageAvailable } from "@/server/emails/templates/coverage-available";
import { renderShiftReminder } from "@/server/emails/templates/shift-reminder";
import { renderShiftNoCheckin } from "@/server/emails/templates/shift-no-checkin";
import { renderCoverageFilled } from "@/server/emails/templates/coverage-filled";
import { renderCoverageFilledPersonal } from "@/server/emails/templates/coverage-filled-personal";

function asSentence(value: string): string {
  const trimmed = value.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** Jobs queued before `startAt` was added carry the formatted date and time. */
type CancelledShift =
  | { startAt: string }
  | { startAt?: never; date: string; time: string };

export interface ScheduleChangeSummary {
  from: string;
  shifts: CancelledShift[];
}

/** What a notification needs to say when a shift is, wherever it's read. */
interface ShiftWhen {
  shiftStartAt?: string;
  /** Filled in from `shiftStartAt` by `localizeNotificationContext`. */
  shiftDate: string;
}

/** e.g. "October 4, 2027 at 10:00 a.m. (Vancouver time)" */
export function describeShiftStart(
  startAt: Temporal.Instant,
  timeZone: string,
): string {
  return `${formatDate(startAt, { timeZone })} at ${formatTime(startAt, { timeZone })} (${timeZoneLabel(timeZone)})`;
}

/**
 * Fills in when the shift is, in the recipient's zone. Contexts carry the
 * instant until then, since one event goes to people in different zones. A job
 * queued before contexts carried it keeps the text it was queued with.
 */
export function localizeNotificationContext(
  context: Record<string, unknown>,
  timeZone: string,
): Record<string, unknown> {
  if (typeof context.shiftStartAt !== "string") return context;
  return {
    ...context,
    timeZone,
    shiftDate: describeShiftStart(
      Temporal.Instant.from(context.shiftStartAt),
      timeZone,
    ),
  };
}

function describeCancelledShift(shift: CancelledShift, timeZone: string) {
  if (shift.startAt === undefined)
    return {
      date: formatShortDate(Temporal.PlainDate.from(shift.date)),
      time: shift.time,
    };
  const startAt = Temporal.Instant.from(shift.startAt);
  return {
    date: formatShortDate(startAt, { timeZone }),
    time: formatTime(startAt, { timeZone }),
  };
}

export interface ShiftCancelledContext extends ShiftWhen {
  scheduleChange?: ScheduleChangeSummary;
  /** The zone the context was localized to. */
  timeZone?: string;
  shiftId: string;
  className: string;
  cancelReason: string;
  cancelledByName: string;
}

export interface CoverageRequestedContext extends ShiftWhen {
  coverageRequestId: string;
  coverageRequestVersion?: number;
  shiftId: string;
  className: string;
  requestingVolunteerName: string;
  reason: string;
}

export interface CoverageAvailableContext extends ShiftWhen {
  coverageRequestId: string;
  coverageRequestVersion?: number;
  shiftId: string;
  className: string;
}

export interface ShiftReminderContext extends ShiftWhen {
  shiftId: string;
  className: string;
  /** Only on jobs queued before `shiftDate` included the time. */
  shiftTime?: string;
}

export interface ShiftNoCheckinContext extends ShiftWhen {
  shiftId: string;
  className: string;
  volunteerNames: string;
  volunteerCount: number;
}

export interface CoverageFilledContext extends ShiftWhen {
  coverageRequestId: string;
  coverageRequestVersion?: number;
  shiftId: string;
  className: string;
  coveredByVolunteerName: string;
  requestingVolunteerName: string;
  requestingVolunteerUserId?: string;
}

export interface CoverageFilledPersonalContext extends ShiftWhen {
  coverageRequestId: string;
  coverageRequestVersion?: number;
  shiftId: string;
  className: string;
  coveredByVolunteerName: string;
  requestingVolunteerUserId?: string;
}

function reminderDate({ shiftDate, shiftTime }: ShiftReminderContext) {
  return shiftTime ? `${shiftDate} at ${shiftTime}` : shiftDate;
}

export const notificationTypes = {
  "shift.cancelled": {
    key: "shift.cancelled",
    label: "Shift cancellations",
    description: {
      admin: "Get notified when any shift is cancelled across the program.",
      instructor: "Get notified when a shift you're instructing is cancelled.",
      volunteer: "Get notified when a shift you're assigned to is cancelled.",
    },
    applicableRoles: ["admin", "volunteer", "instructor"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) =>
      ctx.scheduleChange
        ? `Schedule changed: ${ctx.className}`
        : `Shift Cancelled: ${ctx.className}`,
    body: (ctx) =>
      ctx.scheduleChange
        ? `The schedule changed from ${formatShortDate(Temporal.PlainDate.from(ctx.scheduleChange.from))}. The following shifts were cancelled: ${ctx.scheduleChange.shifts.map((shift) => describeCancelledShift(shift, ctx.timeZone ?? NEURON_TIMEZONE).date).join("; ")} (${timeZoneLabel(ctx.timeZone ?? NEURON_TIMEZONE)}). Check the schedule for current dates and times.`
        : `The shift on ${ctx.shiftDate} for ${ctx.className} has been cancelled.${ctx.cancelReason.trim() ? " Reason: " + asSentence(ctx.cancelReason.trim()) : ""}`,
    linkUrl: (ctx) =>
      ctx.scheduleChange ? "/schedule" : `/schedule?shiftId=${ctx.shiftId}`,
    sourceType: "shift",
    sourceId: (ctx) => ctx.shiftId,
    renderEmail: (ctx) =>
      ctx.scheduleChange
        ? renderScheduleChanged({
            className: ctx.className,
            effectiveDate: formatDate(
              Temporal.PlainDate.from(ctx.scheduleChange.from),
            ),
            cancelledShifts: ctx.scheduleChange.shifts.map((shift) => {
              const { date, time } = describeCancelledShift(
                shift,
                ctx.timeZone ?? NEURON_TIMEZONE,
              );
              return `${date} at ${time}`;
            }),
            timeZoneLabel: timeZoneLabel(ctx.timeZone ?? NEURON_TIMEZONE),
            scheduleUrl: new URL("/schedule", env.NEURON_BASE_URL).toString(),
          })
        : renderShiftCancelled(ctx),
  } satisfies NotificationTypeDefinition<ShiftCancelledContext>,

  "coverage.requested": {
    key: "coverage.requested",
    label: "Coverage requests",
    description: {
      admin: "Get notified when any volunteer requests coverage for a shift.",
      instructor:
        "Get notified when a volunteer requests coverage for one of your classes.",
    },
    applicableRoles: ["admin", "instructor"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Coverage Needed: ${ctx.className}`,
    body: (ctx) =>
      `${ctx.requestingVolunteerName} is requesting coverage for ${ctx.className} on ${ctx.shiftDate}.`,
    linkUrl: (ctx) => `/coverage?requestId=${ctx.coverageRequestId}`,
    sourceType: "coverageRequest",
    sourceId: (ctx) => ctx.coverageRequestId,
    renderEmail: (ctx) =>
      renderCoverageRequested({
        className: ctx.className,
        shiftDate: ctx.shiftDate,
        requestingVolunteerName: ctx.requestingVolunteerName,
        reason: ctx.reason,
      }),
  } satisfies NotificationTypeDefinition<CoverageRequestedContext>,

  "coverage.available": {
    key: "coverage.available",
    label: "Coverage opportunities",
    description:
      "Get notified when a shift you're eligible for needs coverage.",
    applicableRoles: ["volunteer"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Coverage Opportunity: ${ctx.className}`,
    body: (ctx) =>
      `A shift for ${ctx.className} on ${ctx.shiftDate} needs coverage.`,
    linkUrl: (ctx) => `/coverage?requestId=${ctx.coverageRequestId}`,
    sourceType: "coverageRequest",
    sourceId: (ctx) => ctx.coverageRequestId,
    renderEmail: (ctx) =>
      renderCoverageAvailable({
        className: ctx.className,
        shiftDate: ctx.shiftDate,
        coverageRequestId: ctx.coverageRequestId,
      }),
  } satisfies NotificationTypeDefinition<CoverageAvailableContext>,

  "shift.reminder": {
    key: "shift.reminder",
    label: "Shift reminders",
    description: "Get a reminder one hour before your upcoming shifts.",
    applicableRoles: ["volunteer"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Shift Reminder: ${ctx.className}`,
    body: (ctx) =>
      `Your shift for ${ctx.className} is on ${reminderDate(ctx)}.`,
    linkUrl: (ctx) => `/schedule?shiftId=${ctx.shiftId}`,
    sourceType: "shift",
    sourceId: (ctx) => ctx.shiftId,
    renderEmail: (ctx) =>
      renderShiftReminder({
        className: ctx.className,
        shiftDate: reminderDate(ctx),
        shiftId: ctx.shiftId,
      }),
  } satisfies NotificationTypeDefinition<ShiftReminderContext>,

  "shift.no-checkin": {
    key: "shift.no-checkin",
    label: "Missed check-ins",
    description:
      "Get notified when volunteers don't check in for their scheduled shift.",
    applicableRoles: ["admin"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Missed Check-in: ${ctx.className}`,
    body: (ctx) =>
      `${ctx.volunteerCount} volunteer${ctx.volunteerCount !== 1 ? "s" : ""} did not check in for ${ctx.className} on ${ctx.shiftDate}: ${ctx.volunteerNames}.`,
    linkUrl: (ctx) => `/schedule?shiftId=${ctx.shiftId}`,
    sourceType: "shift",
    sourceId: (ctx) => ctx.shiftId,
    renderEmail: (ctx) =>
      renderShiftNoCheckin({
        className: ctx.className,
        shiftDate: ctx.shiftDate,
        volunteerNames: ctx.volunteerNames,
        volunteerCount: ctx.volunteerCount,
      }),
  } satisfies NotificationTypeDefinition<ShiftNoCheckinContext>,

  "coverage.filled": {
    key: "coverage.filled",
    label: "Coverage updates",
    description: {
      admin: "Get notified when a volunteer picks up an open coverage request.",
      instructor:
        "Get notified when coverage is filled for one of your classes.",
    },
    applicableRoles: ["admin", "instructor"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Coverage Filled: ${ctx.className}`,
    body: (ctx) =>
      `${ctx.coveredByVolunteerName} has picked up the shift for ${ctx.className} on ${ctx.shiftDate} (originally requested by ${ctx.requestingVolunteerName}).`,
    linkUrl: (ctx) => `/coverage?requestId=${ctx.coverageRequestId}`,
    sourceType: "coverageRequest",
    sourceId: (ctx) => ctx.coverageRequestId,
    renderEmail: (ctx) =>
      renderCoverageFilled({
        className: ctx.className,
        shiftDate: ctx.shiftDate,
        coveredByVolunteerName: ctx.coveredByVolunteerName,
        requestingVolunteerName: ctx.requestingVolunteerName,
      }),
  } satisfies NotificationTypeDefinition<CoverageFilledContext>,

  "coverage.filled-personal": {
    key: "coverage.filled-personal",
    label: "Your coverage requests",
    description:
      "Get notified when another volunteer picks up a shift you requested coverage for.",
    applicableRoles: ["volunteer"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Your Coverage Request Was Filled: ${ctx.className}`,
    body: (ctx) =>
      `Good news! ${ctx.coveredByVolunteerName} has picked up your shift for ${ctx.className} on ${ctx.shiftDate}. You no longer need to attend this shift.`,
    linkUrl: (ctx) => `/coverage?requestId=${ctx.coverageRequestId}`,
    sourceType: "coverageRequest",
    sourceId: (ctx) => ctx.coverageRequestId,
    renderEmail: (ctx) =>
      renderCoverageFilledPersonal({
        className: ctx.className,
        shiftDate: ctx.shiftDate,
        coveredByVolunteerName: ctx.coveredByVolunteerName,
      }),
  } satisfies NotificationTypeDefinition<CoverageFilledPersonalContext>,
} as const;

export type NotificationType = keyof typeof notificationTypes;

export type NotificationContextMap = {
  [K in NotificationType]: (typeof notificationTypes)[K] extends NotificationTypeDefinition<
    infer TContext
  >
    ? TContext
    : never;
};

export const getNotificationTypeDefinition = (
  type: string,
): NotificationTypeDefinition | undefined => {
  if (!(type in notificationTypes)) return undefined;
  // Each registry entry is a NotificationTypeDefinition<SpecificContext>, which
  // is structurally compatible when the context arg is Record<string, unknown>.
  // The cast is safe because _processNotification always passes the context
  // that the NotificationEventService assembled for this specific type.
  return notificationTypes[type as NotificationType] as unknown as
    | NotificationTypeDefinition
    | undefined;
};

export const allNotificationTypes = Object.keys(
  notificationTypes,
) as NotificationType[];
