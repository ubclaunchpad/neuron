import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
  lockShiftForShare,
} from "@/server/services/entity/shiftQueries";
import { formatDate, formatTime } from "@/server/lib/temporal";
import type { RegisteredJob } from "../types";

export type CheckShiftNotificationsPayload = {
  shiftId: string;
  checkType: "reminder" | "no-checkin";
};

export const checkShiftNotificationsJob: RegisteredJob<CheckShiftNotificationsPayload> =
  {
    name: "jobs.check-shift-notifications",
    retryOpts: {
      retryLimit: 2,
      retryDelay: 60,
      retryBackoff: true,
    },
    handler: async (payload, { cradle }) => {
      const { shiftId, checkType } = payload;
      const { db, notificationEventService } = cradle;

      await db.transaction(async (tx) => {
        const shiftRow = await lockShiftForShare(tx, shiftId);

        if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) return;

        switch (checkType) {
          case "reminder": {
            if (
              Temporal.Instant.compare(
                shiftRow.startAt,
                Temporal.Now.instant(),
              ) <= 0
            ) {
              return;
            }
            const roster = await getEffectiveShiftVolunteers(
              tx,
              shiftRow.scheduleId,
              shiftId,
            );
            if (roster.length === 0) return;
            await notificationEventService.notifyShiftReminder(
              {
                shiftId,
                className: shiftRow.className,
                shiftDate: formatDate(shiftRow.startAt),
                shiftTime: formatTime(shiftRow.startAt),
              },
              tx,
            );
            return;
          }
          case "no-checkin": {
            const missingNames = await getMissingShiftVolunteerNames(
              tx,
              shiftId,
              shiftRow.scheduleId,
            );
            if (missingNames.length === 0) return;

            await notificationEventService.notifyShiftNoCheckin(
              {
                shiftId,
                className: shiftRow.className,
                shiftDate: formatDate(shiftRow.startAt),
                volunteerNames: missingNames.join(", "),
                volunteerCount: missingNames.length,
              },
              tx,
            );
            return;
          }
        }
      });
    },
  };
