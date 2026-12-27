import {
  getNotificationDeliveryPolicy,
  shallowEqualRecord,
} from "@/server/notifications/delivery-policies";
import { getNotificationTypeDefinition } from "@/server/notifications/registry";
import { isActiveUser } from "@/server/services/entity/userQueries";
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
        if (!(await isActiveUser(tx, delivery.recipientUserId))) {
          return null;
        }
        const policy = getNotificationDeliveryPolicy(delivery.type);
        if (!policy) return null;
        const { context, actorId, recipientUserId } = delivery;
        if (policy.prepareEmail) {
          return policy.prepareEmail(tx, { context, actorId, recipientUserId });
        }
        const result = await policy.prepareFanout(tx, {
          context,
          actorId,
          audience: { kind: "user", userId: recipientUserId },
        });
        if (
          result?.eligibleUserIds &&
          !result.eligibleUserIds.has(recipientUserId)
        ) {
          return null;
        }
        return result;
      });
      if (!prepared) return;

      const typeDef = getNotificationTypeDefinition(delivery.type);
      const contextChanged = !shallowEqualRecord(
        prepared.context,
        delivery.context,
      );
      if (typeDef && (contextChanged || (!html && typeDef.renderEmail))) {
        subject = typeDef.title(prepared.context);
        text = typeDef.body(prepared.context);
        html = undefined;
        if (typeDef.renderEmail) {
          try {
            const rendered = await typeDef.renderEmail(prepared.context);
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
