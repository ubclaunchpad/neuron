import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
  lockShiftForShare,
} from "@/server/services/entity/shiftQueries";
import type { RegisteredJob } from "../types";

export type CheckShiftNotificationsPayload = {
  shiftId: string;
  checkType: "reminder" | "no-checkin";
  // The time this check was planned for. A later scan plans a moved shift's.
  startAt?: string;
  endAt?: string;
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
      const { shiftId, checkType, startAt, endAt } = payload;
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
              ) <= 0 ||
              (startAt && startAt !== shiftRow.startAt.toString())
            ) {
              return;
            }
            const roster = await getEffectiveShiftVolunteers(tx, shiftId);
            if (roster.length === 0) return;
            await notificationEventService.notifyShiftReminder(
              {
                shiftId,
                className: shiftRow.className,
                shiftStartAt: shiftRow.startAt,
              },
              tx,
            );
            return;
          }
          case "no-checkin": {
            if (endAt && endAt !== shiftRow.endAt.toString()) return;
            const missingNames = await getMissingShiftVolunteerNames(
              tx,
              shiftId,
            );
            if (missingNames.length === 0) return;

            await notificationEventService.notifyShiftNoCheckin(
              {
                shiftId,
                className: shiftRow.className,
                shiftStartAt: shiftRow.startAt,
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
