import { NEURON_TIMEZONE } from "@/lib/constants";
import { resolveTimeZone } from "@/lib/time-zone";
import {
  getNotificationDeliveryPolicy,
  shallowEqualRecord,
} from "@/server/notifications/delivery-policies";
import {
  getNotificationTypeDefinition,
  localizeNotificationContext,
} from "@/server/notifications/registry";
import { getActiveUserRecipient } from "@/server/services/entity/userQueries";
import type { RegisteredJob } from "../types";

export interface SendEmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
  notification?: {
    type: string;
    context: Record<string, unknown>;
    actorId?: string;
    recipientUserId: string;
  };
}

export const sendEmailJob: RegisteredJob<SendEmailPayload> = {
  name: "jobs.send-email",
  retryOpts: {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
  },
  handler: async (payload, { cradle }) => {
    const { emailService } = cradle;
    const delivery = payload.notification;
    let { subject, text, html } = payload;

    if (delivery) {
      const prepared = await cradle.db.transaction(async (tx) => {
        const recipient = await getActiveUserRecipient(
          tx,
          delivery.recipientUserId,
        );
        if (!recipient) return null;
        const policy = getNotificationDeliveryPolicy(delivery.type);
        if (!policy) return null;
        const result = policy.prepareEmail
          ? await policy.prepareEmail(tx, {
              context: delivery.context,
              actorId: delivery.actorId,
              recipientUserId: delivery.recipientUserId,
            })
          : await policy.prepareFanout(tx, {
              context: delivery.context,
              actorId: delivery.actorId,
              audience: { kind: "user", userId: delivery.recipientUserId },
            });
        return (
          result && {
            context: result.context,
            timeZone: resolveTimeZone(recipient.timeZone),
          }
        );
      });
      if (!prepared) return;

      const typeDef = getNotificationTypeDefinition(delivery.type);
      const contextChanged = !shallowEqualRecord(
        prepared.context,
        delivery.context,
      );
      // Queued HTML is always in the scheduling zone.
      const otherZone = prepared.timeZone !== NEURON_TIMEZONE;
      if (
        typeDef &&
        (contextChanged || otherZone || (!html && typeDef.renderEmail))
      ) {
        const context = localizeNotificationContext(
          prepared.context,
          prepared.timeZone,
        );
        subject = typeDef.title(context);
        text = typeDef.body(context);
        html = undefined;
        if (typeDef.renderEmail) {
          try {
            const rendered = await typeDef.renderEmail(context);
            ({ text, html } = rendered);
          } catch (error) {
            console.error(
              `[notification] Failed to refresh email for ${delivery.type}:`,
              error,
            );
          }
        }
      }
    }

    if (html) {
      await emailService.send(payload.to, subject, text, html);
    } else {
      await emailService.send(payload.to, subject, text);
    }
  },
};
