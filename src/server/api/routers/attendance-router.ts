import { z } from "zod";
import { authorizedProcedure } from "@/server/api/procedures";
import { createTRPCRouter } from "@/server/api/trpc";

const AttendanceAlertsInput = z
  .object({
    date: z.iso.date("Date must be in YYYY-MM-DD format").optional(),
  })
  .optional();

export const attendanceRouter = createTRPCRouter({
  alerts: authorizedProcedure({
    permission: { shifts: ["view-all"] },
  })
    .input(AttendanceAlertsInput)
    .query(({ input, ctx }) =>
      ctx.shiftService.listAttendanceAlerts(undefined, input?.date),
    ),
});
