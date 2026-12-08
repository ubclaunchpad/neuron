import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
} from "@/server/services/entity/shiftRoster";
import type { Drizzle, Transaction } from "@/server/db";
import {
  notification,
  type NotificationDB,
} from "@/server/db/schema/notification";
import { user } from "@/server/db/schema/user";
import {
  schedule,
  volunteerToSchedule,
  instructorToSchedule,
} from "@/server/db/schema/schedule";
import { shift } from "@/server/db/schema/shift";
import {
  getShiftNotificationRecipients,
  notificationSourceStillApplies,
  type NotificationDeliverySource,
} from "@/server/notifications/domain-notifications";
import { getNotificationTypeDefinition } from "@/server/notifications/registry";
import type {
  Audience,
  NotificationChannel,
  NotifyParams,
} from "@/server/notifications/types";
import type { IJobService } from "@/server/services/jobService";
import type { IPreferenceService } from "@/server/services/preferenceService";
import { UserStatus } from "@/models/interfaces";
import { parseNotificationCursor } from "@/models/api/notification";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";

interface ResolvedRecipient {
  userId: string;
  email: string;
}

type NotificationAudience =
  | Audience
  | { kind: "shift-volunteers"; shiftId: string };

interface ProcessNotificationParams {
  type: string;
  audience: NotificationAudience | NotificationAudience[];
  context: Record<string, unknown>;
  actorId?: string;
  idempotencyKey?: string;
  singletonKey?: string;
  excludeUserIds?: string[];
  deliverySource?: NotificationDeliverySource;
  isCancelled?: (tx?: Transaction) => Promise<boolean>;
}

export interface INotificationService {
  notify(params: NotifyParams): Promise<string | null>;
  cancel(jobId: string): Promise<void>;
  cancelPending(singletonKey: string, transaction: Transaction): Promise<void>;

  getNotifications(params: {
    userId: string;
    type?: string;
    read?: boolean;
    archived?: boolean;
    limit?: number;
    cursor?: string;
  }): Promise<{ items: NotificationDB[]; nextCursor: string | null }>;

  getUnreadCount(userId: string): Promise<number>;
  markAsRead(notificationId: string, userId: string): Promise<void>;
  markAsUnread(notificationId: string, userId: string): Promise<void>;
  markAllAsRead(userId: string): Promise<void>;
  archive(notificationId: string, userId: string): Promise<void>;
  unarchive(notificationId: string, userId: string): Promise<void>;
  archiveAll(userId: string): Promise<void>;

  processNotification(params: ProcessNotificationParams): Promise<void>;
}

export class NotificationService implements INotificationService {
  private readonly db: Drizzle;
  private readonly jobService: IJobService;
  private readonly preferenceService: IPreferenceService;

  constructor({
    db,
    jobService,
    preferenceService,
  }: {
    db: Drizzle;
    jobService: IJobService;
    preferenceService: IPreferenceService;
  }) {
    this.db = db;
    this.jobService = jobService;
    this.preferenceService = preferenceService;
  }

  async notify(params: NotifyParams): Promise<string | null> {
    const {
      type,
      audience,
      context,
      actorId,
      deliverAt,
      idempotencyKey,
      singletonKey = idempotencyKey,
      excludeUserIds,
      transaction,
    } = params;

    const payload = {
      type,
      audience,
      context,
      actorId,
      idempotencyKey,
      singletonKey,
      excludeUserIds,
    };

    return this.jobService.run("jobs.process-notification", payload, {
      startAfter: deliverAt,
      singletonKey,
      idempotencyKey,
      transaction,
    });
  }

  async cancel(jobId: string): Promise<void> {
    await this.jobService.cancelJob("jobs.process-notification", jobId);
  }

  async cancelPending(
    singletonKey: string,
    transaction: Transaction,
  ): Promise<void> {
    for (const jobName of [
      "jobs.process-notification",
      "jobs.send-email",
    ] as const) {
      await this.jobService.cancelPending(jobName, singletonKey, {
        transaction,
      });
    }
  }

  async getNotifications({
    userId,
    type,
    read,
    archived,
    limit = 20,
    cursor,
  }: {
    userId: string;
    type?: string;
    read?: boolean;
    archived?: boolean;
    limit?: number;
    cursor?: string;
  }): Promise<{ items: NotificationDB[]; nextCursor: string | null }> {
    const conditions = [eq(notification.userId, userId)];

    if (type !== undefined) {
      conditions.push(eq(notification.type, type));
    }
    if (read !== undefined) {
      conditions.push(eq(notification.read, read));
    }
    // Default to non-archived when not explicitly filtering
    conditions.push(eq(notification.archived, archived ?? false));
    if (cursor !== undefined) {
      const parsed = parseNotificationCursor(cursor);
      if (!parsed) {
        throw new NeuronError(
          "Invalid notification cursor",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      conditions.push(
        sql`(${notification.createdAt}, ${notification.id}) < (${parsed.createdAt}::timestamptz, ${parsed.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select({
        notification,
        createdAtIso: sql<string>`to_char(${notification.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(notification)
      .where(and(...conditions))
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    if (hasMore) rows.pop();

    const lastRow = hasMore && rows.length > 0 ? rows[rows.length - 1]! : null;
    const nextCursor = lastRow
      ? `${lastRow.createdAtIso}|${lastRow.notification.id}`
      : null;

    return { items: rows.map((row) => row.notification), nextCursor };
  }

  async getUnreadCount(userId: string): Promise<number> {
    const [result] = await this.db
      .select({ count: count() })
      .from(notification)
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.read, false),
          eq(notification.archived, false),
        ),
      );
    return result?.count ?? 0;
  }

  async markAsRead(notificationId: string, userId: string): Promise<void> {
    const rows = await this.db
      .update(notification)
      .set({ read: true, readAt: new Date() })
      .where(
        and(
          eq(notification.id, notificationId),
          eq(notification.userId, userId),
        ),
      )
      .returning({ id: notification.id });
    if (rows.length === 0) {
      throw new NeuronError(
        "Notification not found",
        NeuronErrorCodes.NOT_FOUND,
      );
    }
  }

  async markAsUnread(notificationId: string, userId: string): Promise<void> {
    const rows = await this.db
      .update(notification)
      .set({ read: false, readAt: null })
      .where(
        and(
          eq(notification.id, notificationId),
          eq(notification.userId, userId),
        ),
      )
      .returning({ id: notification.id });
    if (rows.length === 0) {
      throw new NeuronError(
        "Notification not found",
        NeuronErrorCodes.NOT_FOUND,
      );
    }
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.db
      .update(notification)
      .set({ read: true, readAt: new Date() })
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.read, false),
          eq(notification.archived, false),
        ),
      );
  }

  async archive(notificationId: string, userId: string): Promise<void> {
    const rows = await this.db
      .update(notification)
      .set({
        archived: true,
        archivedAt: new Date(),
        read: true,
        readAt: new Date(),
      })
      .where(
        and(
          eq(notification.id, notificationId),
          eq(notification.userId, userId),
        ),
      )
      .returning({ id: notification.id });
    if (rows.length === 0) {
      throw new NeuronError(
        "Notification not found",
        NeuronErrorCodes.NOT_FOUND,
      );
    }
  }

  async unarchive(notificationId: string, userId: string): Promise<void> {
    const rows = await this.db
      .update(notification)
      .set({ archived: false, archivedAt: null })
      .where(
        and(
          eq(notification.id, notificationId),
          eq(notification.userId, userId),
        ),
      )
      .returning({ id: notification.id });
    if (rows.length === 0) {
      throw new NeuronError(
        "Notification not found",
        NeuronErrorCodes.NOT_FOUND,
      );
    }
  }

  async archiveAll(userId: string): Promise<void> {
    await this.db
      .update(notification)
      .set({
        archived: true,
        archivedAt: new Date(),
        read: true,
        readAt: new Date(),
      })
      .where(
        and(eq(notification.userId, userId), eq(notification.archived, false)),
      );
  }

  async processNotification({
    type,
    audience,
    context: eventContext,
    actorId,
    idempotencyKey,
    singletonKey = idempotencyKey,
    excludeUserIds,
    deliverySource,
    isCancelled,
  }: ProcessNotificationParams): Promise<void> {
    const typeDef = getNotificationTypeDefinition(type);
    if (!typeDef) {
      console.warn(`[notification] Unknown notification type: ${type}`);
      return;
    }

    const noCheckinShiftId =
      deliverySource?.type === "shift.no-checkin"
        ? deliverySource.shiftId
        : undefined;
    const contextForDelivery = async (db: Drizzle | Transaction) => {
      if (!noCheckinShiftId) return eventContext;

      const missingNames = await getMissingShiftVolunteerNames(
        db,
        noCheckinShiftId,
      );
      if (missingNames.length === 0) return undefined;
      return {
        ...eventContext,
        volunteerNames: missingNames.join(", "),
        volunteerCount: missingNames.length,
      };
    };

    const preliminaryContext = await contextForDelivery(this.db);
    let renderedEmail: { html: string; text: string } | undefined;
    if (preliminaryContext && typeDef.renderEmail) {
      try {
        renderedEmail = await typeDef.renderEmail(preliminaryContext);
      } catch (error) {
        console.error(
          `[notification] Failed to render email template for ${type}:`,
          error,
        );
      }
    }

    await this.db.transaction(async (tx) => {
      // Keep source validation and the audience snapshot valid through fan-out.
      if (
        deliverySource &&
        !(await notificationSourceStillApplies(tx, deliverySource))
      )
        return;
      if (idempotencyKey !== undefined) {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["neuron.notification", idempotencyKey])}, 0))`,
        );

        const [existing] = await tx
          .select({ id: notification.id })
          .from(notification)
          .where(
            sql`regexp_replace(${notification.idempotencyKey}, ':[^:]*$', '') = ${idempotencyKey}`,
          )
          .limit(1);
        if (existing) return;
      }

      const context = noCheckinShiftId
        ? await contextForDelivery(tx)
        : eventContext;
      if (!context) return;
      // If attendance changed during rendering, use the corrected plaintext.
      const email =
        context.volunteerNames === preliminaryContext?.volunteerNames
          ? renderedEmail
          : undefined;

      // Resolve audience(s) to recipients
      const audiences = Array.isArray(audience) ? audience : [audience];
      const allRecipients: ResolvedRecipient[] = [];
      for (const aud of audiences) {
        const resolved = await this.resolveAudience(tx, aud);
        allRecipients.push(...resolved);
      }
      const deduplicated = deduplicateRecipients(allRecipients).sort(
        (first, second) => first.userId.localeCompare(second.userId),
      );

      // Apply exclusions
      const excludeSet = new Set(excludeUserIds ?? []);
      const recipients =
        excludeSet.size > 0
          ? deduplicated.filter((r) => !excludeSet.has(r.userId))
          : deduplicated;
      if (recipients.length === 0) return;

      // Resolve preferences in bulk
      const userIds = recipients.map((r) => r.userId);
      const preferences =
        await this.preferenceService.getPreferencesForRecipients({
          type,
          userIds,
          transaction: tx,
        });

      // Render notification content
      const title = typeDef.title(context);
      const body = typeDef.body(context);
      const linkUrl = typeDef.linkUrl?.(context);
      const sourceType = typeDef.sourceType;
      const sourceId = typeDef.sourceId?.(context);

      // Process in_app channel: batch insert notifications
      const inAppRecipients = recipients.filter((r) => {
        const channelPrefs = preferences.get(r.userId);
        return channelPrefs?.get("in_app") !== false;
      });

      const emailRecipients = recipients.filter(
        (recipient) => preferences.get(recipient.userId)?.get("email") === true,
      );
      if (await isCancelled?.(tx)) return;

      if (inAppRecipients.length > 0) {
        // Use the same idempotency key base but append userId for per-user uniqueness
        const notificationRows = inAppRecipients.map((r) => ({
          userId: r.userId,
          type,
          title,
          body,
          linkUrl,
          sourceType,
          sourceId,
          actorId,
          idempotencyKey:
            idempotencyKey !== undefined
              ? `${idempotencyKey}:${r.userId}`
              : undefined,
        }));

        await tx
          .insert(notification)
          .values(notificationRows)
          .onConflictDoNothing({ target: notification.idempotencyKey });
      }

      for (const recipient of emailRecipients) {
        await this.jobService.run(
          "jobs.send-email",
          {
            to: recipient.email,
            subject: title,
            text: email?.text ?? body,
            ...(email?.html ? { html: email.html } : {}),
            ...(deliverySource && {
              notification: {
                source: deliverySource,
                recipientUserId: recipient.userId,
                ...(noCheckinShiftId &&
                typeof context.volunteerNames === "string"
                  ? { missingVolunteerNames: context.volunteerNames }
                  : {}),
              },
            }),
          },
          {
            transaction: tx,
            singletonKey,
            idempotencyKey:
              idempotencyKey !== undefined
                ? `${idempotencyKey}:${recipient.userId}`
                : undefined,
          },
        );
      }
    });
  }

  private async resolveAudience(
    tx: Transaction,
    audience: NotificationAudience,
  ): Promise<ResolvedRecipient[]> {
    switch (audience.kind) {
      case "user": {
        const [result] = await tx
          .select({ userId: user.id, email: user.email })
          .from(user)
          .where(eq(user.id, audience.userId));
        return result ? [result] : [];
      }

      case "users": {
        if (audience.userIds.length === 0) return [];
        return tx
          .select({ userId: user.id, email: user.email })
          .from(user)
          .where(
            and(
              inArray(user.id, audience.userIds),
              eq(user.status, UserStatus.active),
            ),
          );
      }

      case "role": {
        return tx
          .select({ userId: user.id, email: user.email })
          .from(user)
          .where(
            and(
              eq(user.role, audience.role),
              eq(user.status, UserStatus.active),
            ),
          );
      }

      case "shift":
        return getShiftNotificationRecipients(tx, audience.shiftId);

      case "shift-volunteers": {
        const [shiftRow] = await tx
          .select({ scheduleId: shift.scheduleId })
          .from(shift)
          .where(eq(shift.id, audience.shiftId));
        if (!shiftRow) return [];
        return getEffectiveShiftVolunteers(
          tx,
          shiftRow.scheduleId,
          audience.shiftId,
        );
      }

      case "class": {
        // Get all volunteers and instructors across all schedules for a class
        const schedules = await tx
          .select({ id: schedule.id })
          .from(schedule)
          .where(eq(schedule.courseId, audience.classId));

        const scheduleIds = schedules.map((s) => s.id);
        if (scheduleIds.length === 0) return [];

        const volunteers = await tx
          .select({ userId: user.id, email: user.email })
          .from(volunteerToSchedule)
          .innerJoin(user, eq(user.id, volunteerToSchedule.volunteerUserId))
          .where(
            and(
              inArray(volunteerToSchedule.scheduleId, scheduleIds),
              eq(user.status, UserStatus.active),
            ),
          );

        const instructors = await tx
          .select({ userId: user.id, email: user.email })
          .from(instructorToSchedule)
          .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
          .where(
            and(
              inArray(instructorToSchedule.scheduleId, scheduleIds),
              eq(user.status, UserStatus.active),
            ),
          );

        return deduplicateRecipients([...volunteers, ...instructors]);
      }
    }
  }
}

function deduplicateRecipients(
  recipients: ResolvedRecipient[],
): ResolvedRecipient[] {
  const seen = new Set<string>();
  return recipients.filter((r) => {
    if (seen.has(r.userId)) return false;
    seen.add(r.userId);
    return true;
  });
}
