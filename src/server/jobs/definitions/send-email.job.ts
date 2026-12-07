import {
  notificationSourceStillApplies,
  type NotificationDeliverySource,
} from "@/server/notifications/domain-notifications";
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
  handler: async (payload, { cradle, isCancelled }) => {
    const { emailService } = cradle;
    const delivery = payload.notification;
    if (delivery) {
      const applies = await cradle.db.transaction((tx) =>
        notificationSourceStillApplies(tx, delivery.source, delivery),
      );
      if (!applies) return;
    }
    if (await isCancelled?.()) return;
    if (payload.html) {
      await emailService.send(
        payload.to,
        payload.subject,
        payload.text,
        payload.html,
      );
    } else {
      await emailService.send(payload.to, payload.subject, payload.text);
    }
  },
};
