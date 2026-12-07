import { eq } from "drizzle-orm";
import { shift, shiftAttendance } from "@/server/db/schema";
import { course } from "@/server/db/schema/course";
import { formatDate, formatTime } from "@/lib/constants";
import { getEffectiveShiftVolunteers } from "@/server/notifications/domain-notifications";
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
    handler: async (payload, { cradle, isCancelled }) => {
      const { shiftId, checkType } = payload;
      const { db, notificationEventService } = cradle;

      if (await isCancelled?.()) return;

      await db.transaction(async (tx) => {
        // Fetch shift details
        const [shiftRow] = await tx
          .select({
            startAt: shift.startAt,
            canceled: shift.canceled,
            scheduleId: shift.scheduleId,
            className: course.name,
          })
          .from(shift)
          .innerJoin(course, eq(course.id, shift.courseId))
          .where(eq(shift.id, shiftId))
          .for("share", { of: shift });

        if (!shiftRow || shiftRow.canceled) return;

        if (checkType === "reminder") {
          if (await isCancelled?.()) return;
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
          const effectiveVolunteers = await getEffectiveShiftVolunteers(
            tx,
            shiftRow.scheduleId,
            shiftId,
          );
          if (effectiveVolunteers.length === 0) return;

          // no-checkin: find volunteers who have no attendance record
          const attendanceRecords = await tx
            .select({ userId: shiftAttendance.userId })
            .from(shiftAttendance)
            .where(eq(shiftAttendance.shiftId, shiftId));

          const checkedInUserIds = new Set(
            attendanceRecords.map((a) => a.userId),
          );
          const missingVolunteers = effectiveVolunteers.filter(
            (v) => !checkedInUserIds.has(v.userId),
          );

          if (missingVolunteers.length === 0) return;

          if (await isCancelled?.()) return;
          await notificationEventService.notifyShiftNoCheckin(
            {
              shiftId,
              className: shiftRow.className,
              shiftDate: formatDate(shiftRow.startAt),
              volunteerNames: missingVolunteers.map((v) => v.name).join(", "),
              volunteerCount: missingVolunteers.length,
            },
            tx,
          );
        }
      });
    },
  };
