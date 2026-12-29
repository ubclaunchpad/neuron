import { randomUUID } from "node:crypto";
import {
  reminderWhen,
  shiftWhen,
  type ScheduleChangeSummary,
} from "@/server/notifications/registry";
import type { Drizzle, Transaction } from "@/server/db";
import type { INotificationService } from "@/server/services/notificationService";
import {
  getClassInstructorUserIds,
  getScheduleStaffRecipients,
} from "@/server/services/entity/classQueries";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import {
  getShiftNotificationRecipients,
  shiftReminderKey,
} from "@/server/services/entity/shiftQueries";

// Cancelling the rest of a schedule sends one summary, with its first shift.
export type ScheduleNotice = "included" | { summary: ScheduleChangeSummary };

interface ShiftCancelledParams {
  batch?: ScheduleNotice;
  participants?: string[];
  coverageCancelled?: boolean;
  shiftId: string;
  scheduleId: string;
  className: string;
  shiftStartAt: Temporal.Instant;
  cancelReason: string;
  cancelledByUserId?: string;
  cancelledByName: string;
}

interface ShiftMovedParams {
  shiftId: string;
  coverageRequestId: string;
  coveredByVolunteerUserId: string;
  className: string;
  previousStartAt: Temporal.Instant;
  previousEndAt: Temporal.Instant;
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  movedByUserId?: string;
}

interface CoverageRequestedParams {
  coverageRequestId: string;
  coverageRequestVersion: number;
  shiftId: string;
  classId: string;
  className: string;
  shiftStartAt: Temporal.Instant;
  shiftEndAt: Temporal.Instant;
  requestingVolunteerUserId: string;
  requestingVolunteerName: string;
  reason: string;
}

type CoverageAvailableParams = Omit<
  CoverageRequestedParams,
  "reason" | "requestingVolunteerName"
>;

interface ShiftReminderParams {
  shiftId: string;
  className: string;
  shiftStartAt: Temporal.Instant;
}

interface ShiftNoCheckinParams {
  shiftId: string;
  className: string;
  shiftStartAt: Temporal.Instant;
  volunteerNames: string;
  volunteerCount: number;
}

interface CoverageFilledParams {
  coverageRequestId: string;
  coverageRequestVersion: number;
  shiftId: string;
  classId: string;
  className: string;
  shiftStartAt: Temporal.Instant;
  coveredByVolunteerUserId: string;
  coveredByVolunteerName: string;
  requestingVolunteerUserId: string;
  requestingVolunteerName: string;
}

export interface INotificationEventService {
  notifyShiftCancelled(
    params: ShiftCancelledParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyShiftMoved(params: ShiftMovedParams, tx?: Transaction): Promise<void>;
  notifyCoverageRequested(
    params: CoverageRequestedParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyCoverageAvailable(
    params: CoverageAvailableParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyShiftReminder(
    params: ShiftReminderParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyShiftNoCheckin(
    params: ShiftNoCheckinParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyCoverageFilled(
    params: CoverageFilledParams,
    tx?: Transaction,
  ): Promise<void>;
}

export class NotificationEventService implements INotificationEventService {
  private readonly notificationService: INotificationService;
  private readonly db: Drizzle;

  constructor({
    notificationService,
    db,
  }: {
    notificationService: INotificationService;
    db: Drizzle;
  }) {
    this.notificationService = notificationService;
    this.db = db;
  }

  async notifyShiftCancelled(
    params: ShiftCancelledParams,
    tx?: Transaction,
  ): Promise<void> {
    const { shiftId, batch, participants = [], coverageCancelled } = params;
    const coverageNote =
      "Any coverage you requested or accepted for this shift is cancelled. It does not transfer to another shift.";
    const context = {
      shiftId,
      className: params.className,
      ...shiftWhen(params.shiftStartAt),
      cancelReason: coverageCancelled
        ? [params.cancelReason, coverageNote].filter(Boolean).join(" ")
        : params.cancelReason,
      cancelledByName: params.cancelledByName,
    };
    // The summary uses a schedule roster. A substitute or early check-in can
    // belong to just one meeting, including a later date in the batch.
    if (batch && participants.length) {
      await this.notificationService.notify({
        type: "shift.cancelled",
        audience: { kind: "users", userIds: participants },
        context,
        actorId: params.cancelledByUserId,
        idempotencyKey: `shift-activity-cancelled-${shiftId}`,
        transaction: tx,
      });
    }
    if (batch === "included") return;
    // The summary covers every cancelled shift. Someone kept on this one by an
    // early check-in isn't on the others, so use the schedule's staff.
    const recipients = batch
      ? await getScheduleStaffRecipients(tx ?? this.db, [params.scheduleId])
      : await getShiftNotificationRecipients(tx ?? this.db, shiftId);
    const roster = recipients.map((recipient) => recipient.userId);
    await this.notificationService.notify({
      type: "shift.cancelled",
      audience: [
        {
          kind: "users",
          userIds: batch ? roster : [...new Set([...roster, ...participants])],
        },
        { kind: "role", role: "admin" },
      ],
      context: {
        ...context,
        // The coverage note is about one shift, not the whole summary.
        cancelReason: batch ? params.cancelReason : context.cancelReason,
        scheduleChange: batch?.summary,
      },
      actorId: params.cancelledByUserId,
      idempotencyKey: `shift-cancelled-${shiftId}`,
      transaction: tx,
    });
  }

  async notifyShiftMoved(
    params: ShiftMovedParams,
    tx?: Transaction,
  ): Promise<void> {
    await this.notificationService.notify({
      type: "shift.moved",
      audience: { kind: "user", userId: params.coveredByVolunteerUserId },
      context: {
        shiftId: params.shiftId,
        coverageRequestId: params.coverageRequestId,
        className: params.className,
        ...shiftWhen(params.startAt),
        shiftEndAt: params.endAt.toString(),
        previousStartAt: params.previousStartAt.toString(),
        previousEndAt: params.previousEndAt.toString(),
      },
      actorId: params.movedByUserId,
      // A shift can move back and forth, so nothing about it is unique.
      idempotencyKey: `shift-moved-${randomUUID()}`,
      transaction: tx,
    });
  }

  async notifyCoverageRequested(
    params: CoverageRequestedParams,
    tx?: Transaction,
  ): Promise<void> {
    // 1. Notify admins + class instructors (with reason)
    const instructorIds = await getClassInstructorUserIds(
      tx ?? this.db,
      params.classId,
    );

    await this.notificationService.notify({
      type: "coverage.requested",
      audience: [
        { kind: "role", role: "admin" },
        ...(instructorIds.length > 0
          ? [{ kind: "users" as const, userIds: instructorIds }]
          : []),
      ],
      context: {
        coverageRequestId: params.coverageRequestId,
        coverageRequestVersion: params.coverageRequestVersion,
        shiftId: params.shiftId,
        className: params.className,
        ...shiftWhen(params.shiftStartAt),
        requestingVolunteerName: params.requestingVolunteerName,
        reason: params.reason,
      },
      actorId: params.requestingVolunteerUserId,
      excludeUserIds: [params.requestingVolunteerUserId],
      idempotencyKey: `coverage-requested-${params.coverageRequestId}-v${params.coverageRequestVersion}`,
      transaction: tx,
    });

    await this.notifyCoverageAvailable(params, tx);
  }

  async notifyCoverageAvailable(
    params: CoverageAvailableParams,
    tx?: Transaction,
  ): Promise<void> {
    // 2. Notify eligible volunteers (without reason)
    const eligibleIds = await getEligibleCoverageVolunteerIds(tx ?? this.db, {
      classId: params.classId,
      shiftStartAt: params.shiftStartAt,
      shiftEndAt: params.shiftEndAt,
      excludeUserId: params.requestingVolunteerUserId,
    });

    if (eligibleIds.length > 0) {
      await this.notificationService.notify({
        type: "coverage.available",
        audience: { kind: "users", userIds: eligibleIds },
        context: {
          coverageRequestId: params.coverageRequestId,
          coverageRequestVersion: params.coverageRequestVersion,
          shiftId: params.shiftId,
          className: params.className,
          ...shiftWhen(params.shiftStartAt),
        },
        actorId: params.requestingVolunteerUserId,
        idempotencyKey: `coverage-available-${params.coverageRequestId}-v${params.coverageRequestVersion}`,
        transaction: tx,
      });
    }
  }

  async notifyShiftReminder(
    params: ShiftReminderParams,
    tx?: Transaction,
  ): Promise<void> {
    await this.notificationService.notify({
      type: "shift.reminder",
      audience: { kind: "shift-volunteers", shiftId: params.shiftId },
      context: {
        shiftId: params.shiftId,
        className: params.className,
        ...reminderWhen(params.shiftStartAt),
      },
      idempotencyKey: shiftReminderKey(params.shiftId, params.shiftStartAt),
      transaction: tx,
    });
  }

  async notifyShiftNoCheckin(
    params: ShiftNoCheckinParams,
    tx?: Transaction,
  ): Promise<void> {
    if (params.volunteerCount === 0) return;

    await this.notificationService.notify({
      type: "shift.no-checkin",
      audience: { kind: "role", role: "admin" },
      context: {
        shiftId: params.shiftId,
        className: params.className,
        ...shiftWhen(params.shiftStartAt),
        volunteerNames: params.volunteerNames,
        volunteerCount: params.volunteerCount,
      },
      idempotencyKey: `shift-no-checkin-${params.shiftId}`,
      transaction: tx,
    });
  }

  async notifyCoverageFilled(
    params: CoverageFilledParams,
    tx?: Transaction,
  ): Promise<void> {
    // 1. Notify admins + class instructors
    const instructorIds = await getClassInstructorUserIds(
      tx ?? this.db,
      params.classId,
    );

    await this.notificationService.notify({
      type: "coverage.filled",
      audience: [
        { kind: "role", role: "admin" },
        ...(instructorIds.length > 0
          ? [{ kind: "users" as const, userIds: instructorIds }]
          : []),
      ],
      context: {
        coverageRequestId: params.coverageRequestId,
        coverageRequestVersion: params.coverageRequestVersion,
        shiftId: params.shiftId,
        className: params.className,
        ...shiftWhen(params.shiftStartAt),
        coveredByVolunteerName: params.coveredByVolunteerName,
        requestingVolunteerName: params.requestingVolunteerName,
        requestingVolunteerUserId: params.requestingVolunteerUserId,
      },
      actorId: params.coveredByVolunteerUserId,
      excludeUserIds: [
        params.coveredByVolunteerUserId,
        params.requestingVolunteerUserId,
      ],
      idempotencyKey: `coverage-filled-${params.coverageRequestId}-v${params.coverageRequestVersion}`,
      transaction: tx,
    });

    // 2. Notify requesting volunteer with personal message
    await this.notificationService.notify({
      type: "coverage.filled-personal",
      audience: { kind: "user", userId: params.requestingVolunteerUserId },
      context: {
        coverageRequestId: params.coverageRequestId,
        coverageRequestVersion: params.coverageRequestVersion,
        shiftId: params.shiftId,
        className: params.className,
        ...shiftWhen(params.shiftStartAt),
        coveredByVolunteerName: params.coveredByVolunteerName,
        requestingVolunteerUserId: params.requestingVolunteerUserId,
      },
      actorId: params.coveredByVolunteerUserId,
      idempotencyKey: `coverage-filled-personal-${params.coverageRequestId}-v${params.coverageRequestVersion}`,
      transaction: tx,
    });
  }
}
