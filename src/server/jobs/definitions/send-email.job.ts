import {
  getCurrentNoCheckinContext,
  isActiveRecipient,
  notificationSourceStillApplies,
  type NotificationDeliverySource,
} from "@/server/notifications/domain-notifications";
import { notificationTypes } from "@/server/notifications/registry";
import type { RegisteredJob } from "../types";

export interface SendEmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
  notification?: {
    source: NotificationDeliverySource;
    recipientUserId: string;
    missingVolunteerNames?: string;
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
    if (delivery?.source.type === "shift.no-checkin") {
      const { shiftId } = delivery.source;
      const context = await cradle.db.transaction(async (tx) => {
        if (!(await isActiveRecipient(tx, delivery.recipientUserId))) {
          return undefined;
        }
        return getCurrentNoCheckinContext(tx, shiftId);
      });
      if (!context) return;
      if (!html || context.volunteerNames !== delivery.missingVolunteerNames) {
        const template = notificationTypes["shift.no-checkin"];
        subject = template.title(context);
        text = template.body(context);
        html = undefined;
        try {
          const rendered = await template.renderEmail(context);
          ({ text, html } = rendered);
        } catch (error) {
          console.error(
            "[notification] Failed to refresh missed check-in email",
            error,
          );
        }
      }
    } else if (delivery) {
      const applies = await cradle.db.transaction((tx) =>
        notificationSourceStillApplies(tx, delivery.source, delivery),
      );
      if (!applies) return;
    }
    if (html) {
      await emailService.send(payload.to, subject, text, html);
    } else {
      await emailService.send(payload.to, subject, text);
    }
  },
};
