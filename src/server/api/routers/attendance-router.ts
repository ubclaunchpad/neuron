import { authorizedProcedure } from "@/server/api/procedures";
import { createTRPCRouter } from "@/server/api/trpc";

export const attendanceRouter = createTRPCRouter({
  alerts: authorizedProcedure({
    permission: { shifts: ["view-all"] },
  }).query(({ ctx }) => ctx.shiftService.listAttendanceAlerts()),
});
