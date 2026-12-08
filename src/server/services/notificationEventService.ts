import { randomUUID } from "node:crypto";
import type { Drizzle, Transaction } from "@/server/db";
import type { INotificationService } from "@/server/services/notificationService";
import { getShiftNotificationRecipients } from "@/server/notifications/domain-notifications";
import {
  schedule,
  volunteerToSchedule,
  instructorToSchedule,
} from "@/server/db/schema/schedule";
import { shift } from "@/server/db/schema/shift";
import { user } from "@/server/db/schema/user";
import { UserStatus } from "@/models/interfaces";
import { and, eq, inArray, lt, gt } from "drizzle-orm";

interface ShiftCancelledParams {
  shiftId: string;
  className: string;
  shiftDate: string;
  cancelReason: string;
  cancelledByUserId?: string;
  cancelledByName: string;
}

interface CoverageRequestedParams {
  coverageRequestId: string;
  shiftId: string;
  classId: string;
  className: string;
  shiftDate: string;
  shiftStartAt: Date;
  shiftEndAt: Date;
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
  volunteerUserIds: string[];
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
  cancelCoverageRequested(
    coverageRequestId: string,
    tx: Transaction,
  ): Promise<void>;
  cancelCoverageAvailability(
    coverageRequestId: string,
    tx: Transaction,
  ): Promise<void>;
  notifyShiftReminder(
    params: ShiftReminderParams,
    tx?: Transaction,
  ): Promise<void>;
  notifyShiftNoCheckin(
    params: ShiftNoCheckinParams,
    tx?: Transaction,
  ): Promise<void>;
  cancelShiftCheckNotifications(
    shiftId: string,
    tx: Transaction,
  ): Promise<void>;
  notifyCoverageFilled(
    params: CoverageFilledParams,
    tx?: Transaction,
  ): Promise<void>;
  cancelCoverageFilled(
    coverageRequestId: string,
    tx: Transaction,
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
    const recipients = await getShiftNotificationRecipients(
      tx ?? this.db,
      params.shiftId,
    );
    await this.notificationService.notify({
      type: "shift.cancelled",
      audience: [
        {
          kind: "users",
          userIds: recipients.map((recipient) => recipient.userId),
        },
        { kind: "role", role: "admin" },
      ],
      context: {
        shiftId: params.shiftId,
        className: params.className,
        shiftDate: params.shiftDate,
        cancelReason: params.cancelReason,
        cancelledByName: params.cancelledByName,
      },
      actorId: params.cancelledByUserId,
      idempotencyKey: `shift-cancelled-${params.shiftId}`,
      transaction: tx,
    });
  }

  async notifyCoverageRequested(
    params: CoverageRequestedParams,
    tx?: Transaction,
  ): Promise<void> {
    // 1. Notify admins + class instructors (with reason)
    const instructorIds = await this.getClassInstructorUserIds(
      params.classId,
      tx,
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
        shiftId: params.shiftId,
        className: params.className,
        shiftDate: params.shiftDate,
        requestingVolunteerName: params.requestingVolunteerName,
        reason: params.reason,
      },
      actorId: params.requestingVolunteerUserId,
      excludeUserIds: [params.requestingVolunteerUserId],
      idempotencyKey: `coverage-requested-${params.coverageRequestId}`,
      transaction: tx,
    });

    await this.notifyCoverageAvailable(params, tx);
  }

  async notifyCoverageAvailable(
    params: CoverageAvailableParams,
    tx?: Transaction,
  ): Promise<void> {
    // 2. Notify eligible volunteers (without reason)
    const eligibleIds = await this.getEligibleVolunteerUserIds(
      params.classId,
      params.shiftStartAt,
      params.shiftEndAt,
      params.requestingVolunteerUserId,
      tx,
    );

    if (eligibleIds.length > 0) {
      await this.notificationService.notify({
        type: "coverage.available",
        audience: { kind: "users", userIds: eligibleIds },
        context: {
          coverageRequestId: params.coverageRequestId,
          shiftId: params.shiftId,
          className: params.className,
          shiftDate: params.shiftDate,
        },
        actorId: params.requestingVolunteerUserId,
        singletonKey: `coverage-available-${params.coverageRequestId}`,
        idempotencyKey: `coverage-opportunity-${randomUUID()}`,
        transaction: tx,
      });
    }
  }

  async cancelCoverageRequested(
    coverageRequestId: string,
    tx: Transaction,
  ): Promise<void> {
    await this.notificationService.cancelPending(
      `coverage-requested-${coverageRequestId}`,
      tx,
    );
    await this.cancelCoverageAvailability(coverageRequestId, tx);
  }

  async cancelCoverageAvailability(coverageRequestId: string, tx: Transaction) {
    await this.notificationService.cancelPending(
      `coverage-available-${coverageRequestId}`,
      tx,
    );
  }

  async notifyShiftReminder(
    params: ShiftReminderParams,
    tx?: Transaction,
  ): Promise<void> {
    if (params.volunteerUserIds.length === 0) return;
    await this.notificationService.notify({
      type: "shift.reminder",
      audience: { kind: "users", userIds: params.volunteerUserIds },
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
    const instructorIds = await this.getClassInstructorUserIds(
      params.classId,
      tx,
    );
    const fulfillmentId = randomUUID();
    const [filledKey, personalKey] = coverageFilledKeys(
      params.coverageRequestId,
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
      singletonKey: filledKey,
      idempotencyKey: `coverage-fulfillment-${fulfillmentId}`,
      transaction: tx,
    });

    // 2. Notify requesting volunteer with personal message
    await this.notificationService.notify({
      type: "coverage.filled-personal",
      audience: { kind: "user", userId: params.requestingVolunteerUserId },
      context: {
        coverageRequestId: params.coverageRequestId,
        shiftId: params.shiftId,
        className: params.className,
        shiftDate: params.shiftDate,
        coveredByVolunteerName: params.coveredByVolunteerName,
        requestingVolunteerUserId: params.requestingVolunteerUserId,
      },
      actorId: params.coveredByVolunteerUserId,
      singletonKey: personalKey,
      idempotencyKey: `coverage-fulfillment-personal-${fulfillmentId}`,
      transaction: tx,
    });
  }

  async cancelShiftCheckNotifications(shiftId: string, tx: Transaction) {
    for (const type of ["shift-reminder", "shift-no-checkin"]) {
      await this.notificationService.cancelPending(`${type}-${shiftId}`, tx);
    }
  }

  async cancelCoverageFilled(coverageRequestId: string, tx: Transaction) {
    for (const key of coverageFilledKeys(coverageRequestId)) {
      await this.notificationService.cancelPending(key, tx);
    }
  }

  /**
   * Get instructor user IDs for all schedules of a class.
   */
  private async getClassInstructorUserIds(
    classId: string,
    tx?: Transaction,
  ): Promise<string[]> {
    const db = tx ?? this.db;
    const schedules = await db
      .select({ id: schedule.id })
      .from(schedule)
      .where(eq(schedule.courseId, classId));

    const scheduleIds = schedules.map((s) => s.id);
    if (scheduleIds.length === 0) return [];

    const instructors = await db
      .select({ userId: instructorToSchedule.instructorUserId })
      .from(instructorToSchedule)
      .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
      .where(
        and(
          inArray(instructorToSchedule.scheduleId, scheduleIds),
          eq(user.status, UserStatus.active),
        ),
      );

    return [...new Set(instructors.map((i) => i.userId))];
  }

  /**
   * Get volunteer user IDs for a class who do NOT have a conflicting shift
   * overlapping with the given time window.
   */
  private async getEligibleVolunteerUserIds(
    classId: string,
    shiftStartAt: Date,
    shiftEndAt: Date,
    excludeUserId: string,
    tx?: Transaction,
  ): Promise<string[]> {
    const db = tx ?? this.db;
    // Get all schedules for the class
    const schedules = await db
      .select({ id: schedule.id })
      .from(schedule)
      .where(eq(schedule.courseId, classId));

    const scheduleIds = schedules.map((s) => s.id);
    if (scheduleIds.length === 0) return [];

    // Get all volunteers for the class
    const volunteers = await db
      .select({ userId: volunteerToSchedule.volunteerUserId })
      .from(volunteerToSchedule)
      .where(inArray(volunteerToSchedule.scheduleId, scheduleIds));

    const allVolunteerIds = [
      ...new Set(volunteers.map((v) => v.userId)),
    ].filter((id) => id !== excludeUserId);

    if (allVolunteerIds.length === 0) return [];

    // Find volunteers with a conflicting shift (overlapping time window)
    // Two shifts overlap when: shift.startAt < shiftEndAt AND shift.endAt > shiftStartAt
    const conflicting = await db
      .selectDistinct({ userId: volunteerToSchedule.volunteerUserId })
      .from(volunteerToSchedule)
      .innerJoin(shift, eq(shift.scheduleId, volunteerToSchedule.scheduleId))
      .where(
        and(
          inArray(volunteerToSchedule.volunteerUserId, allVolunteerIds),
          lt(shift.startAt, shiftEndAt),
          gt(shift.endAt, shiftStartAt),
          eq(shift.canceled, false),
        ),
      );

    const conflictingIds = new Set(conflicting.map((c) => c.userId));
    return allVolunteerIds.filter((id) => !conflictingIds.has(id));
  }
}

function coverageFilledKeys(coverageRequestId: string) {
  return [
    `coverage-filled-${coverageRequestId}`,
    `coverage-filled-personal-${coverageRequestId}`,
  ] as const;
}
