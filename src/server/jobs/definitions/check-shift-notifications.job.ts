import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
} from "@/server/services/entity/shiftRoster";
import { eq } from "drizzle-orm";
import { shift } from "@/server/db/schema";
import { course, term } from "@/server/db/schema/course";
import { formatDate, formatTime } from "@/lib/constants";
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
        // Fetch shift details
        const [shiftRow] = await tx
          .select({
            startAt: shift.startAt,
            canceled: shift.canceled,
            scheduleId: shift.scheduleId,
            className: course.name,
            termPublished: term.published,
          })
          .from(shift)
          .innerJoin(course, eq(course.id, shift.courseId))
          .innerJoin(term, eq(term.id, course.termId))
          .where(eq(shift.id, shiftId))
          .for("share", { of: shift });

        if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) return;

        if (checkType === "reminder") {
          if (shiftRow.startAt <= new Date()) return;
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
        } else {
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
        }
      });
    },
  };
