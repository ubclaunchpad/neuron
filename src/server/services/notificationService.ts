import { NEURON_TIMEZONE } from "@/lib/constants";
import { resolveTimeZone } from "@/lib/time-zone";
import { getClassNotificationRecipients } from "@/server/services/entity/classQueries";
import {
  getShiftNotificationRecipients,
  getEffectiveShiftVolunteers,
} from "@/server/services/entity/shiftQueries";
import {
  getActiveUserRecipient,
  getActiveUserRecipientsByIds,
  getActiveUserRecipientsByRole,
  type UserRecipient,
} from "@/server/services/entity/userQueries";
import type { Drizzle, Transaction } from "@/server/db";
import {
  notification,
  notificationEvent,
  type NotificationDB,
} from "@/server/db/schema/notification";
import {
  getNotificationDeliveryPolicy,
  shallowEqualRecord,
} from "@/server/notifications/delivery-policies";
import {
  getNotificationTypeDefinition,
  localizeNotificationContext,
} from "@/server/notifications/registry";
import type {
  Audience,
  NotificationChannel,
  NotifyParams,
} from "@/server/notifications/types";
import type { IJobService } from "@/server/services/jobService";
import type { IPreferenceService } from "@/server/services/preferenceService";
import { parseNotificationCursor } from "@/models/api/notification";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { and, count, desc, eq, sql } from "drizzle-orm";

interface ProcessNotificationParams {
  type: string;
  audience: Audience | Audience[];
  context: Record<string, unknown>;
  actorId?: string;
  idempotencyKey?: string;
  excludeUserIds?: string[];
  validateDelivery?: boolean;
}

export interface INotificationService {
  notify(params: NotifyParams): Promise<string | null>;
  cancel(jobId: string): Promise<void>;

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
      excludeUserIds,
      transaction,
    } = params;

    const payload = {
      type,
      audience,
      context,
      actorId,
      idempotencyKey,
      excludeUserIds,
    };

    return this.jobService.run("jobs.process-notification", payload, {
      startAfter: deliverAt,
      idempotencyKey,
      transaction,
    });
  }

  async cancel(jobId: string): Promise<void> {
    await this.jobService.cancelJob("jobs.process-notification", jobId);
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
      .set({ read: true, readAt: Temporal.Now.instant() })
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
      .set({ read: true, readAt: Temporal.Now.instant() })
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.read, false),
          eq(notification.archived, false),
        ),
      );
  }

  async archive(notificationId: string, userId: string): Promise<void> {
    const now = Temporal.Now.instant();
    const rows = await this.db
      .update(notification)
      .set({
        archived: true,
        archivedAt: now,
        read: true,
        readAt: now,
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
    const now = Temporal.Now.instant();
    await this.db
      .update(notification)
      .set({
        archived: true,
        archivedAt: now,
        read: true,
        readAt: now,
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
    excludeUserIds,
    validateDelivery,
  }: ProcessNotificationParams): Promise<void> {
    const typeDef = getNotificationTypeDefinition(type);
    if (!typeDef) {
      console.warn(`[notification] Unknown notification type: ${type}`);
      return;
    }

    const policy = validateDelivery
      ? getNotificationDeliveryPolicy(type)
      : undefined;
    if (validateDelivery && !policy) return;

    const previewContext = policy?.preparePreviewContext
      ? await policy.preparePreviewContext(this.db, eventContext)
      : eventContext;
    // Most recipients share this zone. For the rest, send-email renders their own.
    let renderedEmail: { html: string; text: string } | undefined;
    if (previewContext && typeDef.renderEmail) {
      try {
        renderedEmail = await typeDef.renderEmail(
          localizeNotificationContext(previewContext, NEURON_TIMEZONE),
        );
      } catch (error) {
        console.error(
          `[notification] Failed to render email template for ${type}:`,
          error,
        );
      }
    }

    await this.db.transaction(async (tx) => {
      // Keep source validation and the audience snapshot valid through fan-out.
      let context = eventContext;
      let effectiveAudience = audience;
      if (policy) {
        const prepared = await policy.prepareFanout(tx, {
          context: eventContext,
          actorId,
          audience,
        });
        if (!prepared) return;
        context = prepared.context;
        effectiveAudience = prepared.audience ?? audience;
      }

      if (idempotencyKey !== undefined) {
        const [claimed] = await tx
          .insert(notificationEvent)
          .values({ eventKey: idempotencyKey, type })
          .onConflictDoNothing({ target: notificationEvent.eventKey })
          .returning({ eventKey: notificationEvent.eventKey });
        if (!claimed) return;
      }

      // If dynamic context changed during rendering, let send-email render fresh HTML.
      const email = shallowEqualRecord(context, previewContext)
        ? renderedEmail
        : undefined;

      // Resolve audience(s) to recipients
      const audiences = Array.isArray(effectiveAudience)
        ? effectiveAudience
        : [effectiveAudience];
      const allRecipients: UserRecipient[] = [];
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
      const bodyFor = (recipient: UserRecipient) =>
        typeDef.body(
          localizeNotificationContext(
            context,
            resolveTimeZone(recipient.timeZone),
          ),
        );
      const linkUrl = typeDef.linkUrl?.(context);
      const sourceType = typeDef.sourceType;
      const sourceId = typeDef.sourceId?.(context);

      // Process in_app channel: batch insert notifications
      const inAppRecipients = recipients.filter((r) => {
        const channelPrefs = preferences.get(r.userId);
        return channelPrefs?.get("in_app") !== false;
      });

      // Direct participants must know when their commitment moves or disappears.
      // Admins monitoring the program still control their wider subscription.
      const participants = new Set(
        type === "shift.cancelled" || type === "shift.moved"
          ? audiences.flatMap((a) =>
              a.kind === "users"
                ? a.userIds
                : a.kind === "user"
                  ? [a.userId]
                  : [],
            )
          : [],
      );
      const emailRecipients = recipients.filter(
        (recipient) =>
          participants.has(recipient.userId) ||
          preferences.get(recipient.userId)?.get("email") === true,
      );

      if (inAppRecipients.length > 0) {
        // Use the same idempotency key base but append userId for per-user uniqueness
        const notificationRows = inAppRecipients.map((r) => ({
          userId: r.userId,
          type,
          title,
          body: bodyFor(r),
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
        const ownEmail =
          resolveTimeZone(recipient.timeZone) === NEURON_TIMEZONE
            ? email
            : undefined;
        await this.jobService.run(
          "jobs.send-email",
          {
            to: recipient.email,
            subject: title,
            text: ownEmail?.text ?? bodyFor(recipient),
            ...(ownEmail?.html ? { html: ownEmail.html } : {}),
            ...(validateDelivery && {
              notification: {
                type,
                context,
                ...(actorId !== undefined ? { actorId } : {}),
                recipientUserId: recipient.userId,
              },
            }),
          },
          {
            transaction: tx,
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
    audience: Audience,
  ): Promise<UserRecipient[]> {
    switch (audience.kind) {
      case "user": {
        const result = await getActiveUserRecipient(tx, audience.userId);
        return result ? [result] : [];
      }

      case "users":
        return getActiveUserRecipientsByIds(tx, audience.userIds);

      case "role":
        return getActiveUserRecipientsByRole(tx, audience.role);

      case "shift":
        return getShiftNotificationRecipients(tx, audience.shiftId);

      case "shift-volunteers":
        return getEffectiveShiftVolunteers(tx, audience.shiftId);

      case "class":
        return getClassNotificationRecipients(tx, audience.classId);
    }
  }
}

function deduplicateRecipients(recipients: UserRecipient[]): UserRecipient[] {
  const seen = new Set<string>();
  return recipients.filter((r) => {
    if (seen.has(r.userId)) return false;
    seen.add(r.userId);
    return true;
  });
}
