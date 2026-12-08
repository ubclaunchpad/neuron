import { getNotificationDeliverySource } from "@/server/notifications/domain-notifications";
import type { Audience } from "@/server/notifications/types";
import type { RegisteredJob } from "../types";

export type ProcessNotificationPayload = {
  type: string;
  audience: Audience | Audience[];
  context: Record<string, unknown>;
  actorId?: string;
  idempotencyKey?: string;
  excludeUserIds?: string[];
};

export const processNotificationJob: RegisteredJob<ProcessNotificationPayload> =
  {
    name: "jobs.process-notification",
    retryOpts: {
      retryLimit: 3,
      retryDelay: 30,
      retryBackoff: true,
    },
    handler: async (payload, { cradle }) => {
      const deliverySource = getNotificationDeliverySource(payload);
      if (deliverySource === null) return;
      await cradle.notificationService.processNotification({
        ...payload,
        audience:
          deliverySource?.type === "shift.reminder"
            ? { kind: "shift-volunteers", shiftId: deliverySource.shiftId }
            : payload.audience,
        deliverySource,
      });
    },
  };
