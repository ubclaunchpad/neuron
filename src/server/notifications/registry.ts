import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatDate, formatShortDate, formatTime } from "@/lib/date-format";
import { timeZoneLabel } from "@/lib/time-zone";
import { renderScheduleChanged } from "@/server/emails/templates/schedule-changed";
import type { NotificationTypeDefinition } from "./types";
import { renderShiftMoved } from "@/server/emails/templates/shift-moved";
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

const describeReason = (reason: string) =>
  reason.trim() ? ` Reason: ${asSentence(reason)}` : "";

/** Jobs queued before `startAt` was added only carry the formatted text. */
interface CancelledShift {
  startAt?: string;
  date: string;
  time: string;
}

// The previous release only reads the text fields below. An old server can
// still pick up a new job while a deploy or a rollback is under way, so new jobs
// carry both. New servers replace the text with the recipient's own.
export function cancelledShift(startAt: Temporal.Instant) {
  const local = startAt.toZonedDateTimeISO(NEURON_TIMEZONE);
  return {
    startAt: startAt.toString(),
    date: local.toPlainDate().toString(),
    time: formatTime(startAt, { timeZone: NEURON_TIMEZONE }),
  } satisfies CancelledShift;
}

export function shiftWhen(startAt: Temporal.Instant) {
  return {
    shiftStartAt: startAt.toString(),
    shiftDate: describeShiftStart(startAt, NEURON_TIMEZONE),
  } satisfies ShiftWhen;
}

/** A reminder used to carry its date and time apart. */
export function reminderWhen(startAt: Temporal.Instant) {
  return {
    shiftStartAt: startAt.toString(),
    shiftDate: formatDate(startAt, { timeZone: NEURON_TIMEZONE }),
    shiftTime: formatTime(startAt, { timeZone: NEURON_TIMEZONE }),
  };
}

/** The shifts cancelled with the rest of a schedule, in date order. */
export interface ScheduleChangeSummary {
  /** e.g. "Mondays weekly, 8–9AM Vancouver time". A class can have several. */
  schedule?: string;
  shifts: CancelledShift[];
}

/** What a notification needs to say when a shift is, wherever it's read. */
interface ShiftWhen {
  shiftStartAt?: string;
  /** Replaced from `shiftStartAt` by `localizeNotificationContext`. */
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
    // `shiftDate` now includes the time.
    shiftTime: undefined,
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

function describeRemaining(
  ctx: ShiftCancelledContext,
  { schedule, shifts }: ScheduleChangeSummary,
) {
  const timeZone = ctx.timeZone ?? NEURON_TIMEZONE;
  const dates = shifts
    .map((shift) => describeCancelledShift(shift, timeZone).date)
    .join("; ");
  const name = schedule ? `${ctx.className} (${schedule})` : ctx.className;
  return `The remaining shifts for ${name} are cancelled: ${dates} (${timeZoneLabel(timeZone)}).${describeReason(ctx.cancelReason)}`;
}

/** When a moved shift now runs and when it used to, in the recipient's zone. */
function describeMove(ctx: ShiftMovedContext) {
  const timeZone = ctx.timeZone ?? NEURON_TIMEZONE;
  const describe = (start: string, end: string) => {
    const [from, to] = [
      Temporal.Instant.from(start),
      Temporal.Instant.from(end),
    ];
    return {
      date: formatDate(from, { timeZone }),
      time: `${formatTime(from, { timeZone })} – ${formatTime(to, { timeZone })}`,
    };
  };
  const moved = describe(ctx.shiftStartAt, ctx.shiftEndAt);
  const previous = describe(ctx.previousStartAt, ctx.previousEndAt);
  return {
    shiftDate: moved.date,
    shiftTime: moved.time,
    timeZoneLabel: timeZoneLabel(timeZone),
    // A move within one day where the class is can cross midnight elsewhere.
    previousTime:
      previous.date === moved.date
        ? previous.time
        : `${previous.date}, ${previous.time}`,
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

export interface ShiftMovedContext extends ShiftWhen {
  shiftId: string;
  className: string;
  shiftStartAt: string;
  shiftEndAt: string;
  previousStartAt: string;
  previousEndAt: string;
  /** The zone the context was localized to. */
  timeZone?: string;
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
  /** Gone once `shiftDate` is localized, which includes the time. */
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
        ? `Remaining Shifts Cancelled: ${ctx.className}`
        : `Shift Cancelled: ${ctx.className}`,
    body: (ctx) =>
      ctx.scheduleChange
        ? describeRemaining(ctx, ctx.scheduleChange)
        : `The shift on ${ctx.shiftDate} for ${ctx.className} has been cancelled.${describeReason(ctx.cancelReason)}`,
    linkUrl: (ctx) =>
      ctx.scheduleChange ? "/schedule" : `/schedule?shiftId=${ctx.shiftId}`,
    sourceType: "shift",
    sourceId: (ctx) => ctx.shiftId,
    renderEmail: (ctx) =>
      ctx.scheduleChange
        ? renderScheduleChanged({
            className: ctx.className,
            schedule: ctx.scheduleChange.schedule,
            cancelledShifts: ctx.scheduleChange.shifts.map((shift) =>
              describeCancelledShift(shift, ctx.timeZone ?? NEURON_TIMEZONE),
            ),
            timeZoneLabel: timeZoneLabel(ctx.timeZone ?? NEURON_TIMEZONE),
            cancelReason: ctx.cancelReason,
            scheduleUrl: new URL("/schedule", env.NEURON_BASE_URL).toString(),
          })
        : renderShiftCancelled(ctx),
  } satisfies NotificationTypeDefinition<ShiftCancelledContext>,

  "shift.moved": {
    key: "shift.moved",
    label: "Shift time changes",
    description:
      "Get notified when the time changes for a shift you're covering.",
    applicableRoles: ["volunteer"],
    channelDefaults: { email: true, in_app: true },
    title: (ctx) => `Shift Time Changed: ${ctx.className}`,
    body: (ctx) => {
      const move = describeMove(ctx);
      return `Your shift for ${ctx.className} on ${move.shiftDate} is now ${move.shiftTime} (${move.timeZoneLabel}), ${asSentence(`previously ${move.previousTime}`)} If you can't make the new time, let your program coordinator know.`;
    },
    linkUrl: (ctx) => `/schedule?shiftId=${ctx.shiftId}`,
    sourceType: "shift",
    sourceId: (ctx) => ctx.shiftId,
    renderEmail: (ctx) =>
      renderShiftMoved({
        className: ctx.className,
        shiftId: ctx.shiftId,
        ...describeMove(ctx),
      }),
  } satisfies NotificationTypeDefinition<ShiftMovedContext>,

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
