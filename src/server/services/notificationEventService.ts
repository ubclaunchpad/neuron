import type { ScheduleChangeSummary } from "@/server/notifications/registry";
import type { Drizzle, Transaction } from "@/server/db";
import type { INotificationService } from "@/server/services/notificationService";
import { getClassInstructorUserIds } from "@/server/services/entity/classQueries";
import { getEligibleCoverageVolunteerIds } from "@/server/services/entity/coverageQueries";
import { getShiftNotificationRecipients } from "@/server/services/entity/shiftQueries";

// A replacement has one roster across all displaced shifts. Volunteers receive
// personal assignment changes and the other recipients get one summary.
export type ReplacementNotice =
  | "included"
  | { summary: ScheduleChangeSummary; volunteerIds: string[] };

interface ShiftCancelledParams {
  replacement?: ReplacementNotice;
  participants?: string[];
  coverageCancelled?: boolean;
  shiftId: string;
  className: string;
  shiftDate: string;
  cancelReason: string;
  cancelledByUserId?: string;
  cancelledByName: string;
}

interface CoverageRequestedParams {
  coverageRequestId: string;
  coverageRequestVersion: number;
  shiftId: string;
  classId: string;
  className: string;
  shiftDate: string;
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
  shiftDate: string;
  shiftTime: string;
}

interface ShiftNoCheckinParams {
  shiftId: string;
  className: string;
  shiftDate: string;
  volunteerNames: string;
  volunteerCount: number;
}

interface CoverageFilledParams {
  coverageRequestId: string;
  coverageRequestVersion: number;
  shiftId: string;
  classId: string;
  className: string;
  shiftDate: string;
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
    const {
      shiftId,
      replacement,
      participants = [],
      coverageCancelled,
    } = params;
    const context = {
      shiftId,
      className: params.className,
      shiftDate: params.shiftDate,
      cancelReason: params.cancelReason,
      cancelledByName: params.cancelledByName,
    };
    const coverageNote =
      "Any coverage you requested or accepted for this shift is cancelled. It does not transfer to another shift.";
    // The summary uses a schedule roster. A substitute or early check-in can
    // belong to just one meeting, including a later date in the batch.
    if (replacement && participants.length) {
      await this.notificationService.notify({
        type: "shift.cancelled",
        audience: { kind: "users", userIds: participants },
        context: {
          ...context,
          cancelReason: coverageCancelled ? coverageNote : context.cancelReason,
        },
        actorId: params.cancelledByUserId,
        idempotencyKey: `shift-activity-cancelled-${shiftId}`,
        transaction: tx,
      });
    }
    if (replacement === "included") return;
    const recipients = await getShiftNotificationRecipients(
      tx ?? this.db,
      shiftId,
    );
    const roster = recipients.map((recipient) => recipient.userId);
    await this.notificationService.notify({
      type: "shift.cancelled",
      excludeUserIds: replacement?.volunteerIds,
      audience: [
        {
          kind: "users",
          userIds: replacement
            ? roster
            : [...new Set([...roster, ...participants])],
        },
        { kind: "role", role: "admin" },
      ],
      context: {
        ...context,
        scheduleChange: replacement?.summary,
        cancelReason:
          !replacement && coverageCancelled
            ? [context.cancelReason, coverageNote].filter(Boolean).join(" ")
            : context.cancelReason,
      },
      actorId: params.cancelledByUserId,
      idempotencyKey: `shift-cancelled-${shiftId}`,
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
        shiftDate: params.shiftDate,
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
          shiftDate: params.shiftDate,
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
        shiftDate: params.shiftDate,
        shiftTime: params.shiftTime,
      },
      idempotencyKey: `shift-reminder-${params.shiftId}`,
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
        shiftDate: params.shiftDate,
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
        shiftDate: params.shiftDate,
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
        shiftDate: params.shiftDate,
        coveredByVolunteerName: params.coveredByVolunteerName,
        requestingVolunteerUserId: params.requestingVolunteerUserId,
      },
      actorId: params.coveredByVolunteerUserId,
      idempotencyKey: `coverage-filled-personal-${params.coverageRequestId}-v${params.coverageRequestVersion}`,
      transaction: tx,
    });
  }
}
