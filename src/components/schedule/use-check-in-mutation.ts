import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { toast } from "sonner";
import type { ShiftAttendanceSummary } from "@/models/shift";
import { clientApi } from "@/trpc/client";
import { isOutdated } from "@/trpc/error-message";
import type { RouterOutputs } from "@/trpc/types";
import { SHIFT_RANGE_KEY } from "./hooks/use-shift-range";
import { useRefreshShiftDetails } from "./use-refresh-shift-details";

type ShiftPage = RouterOutputs["shift"]["list"];

function withAttendance(
  page: ShiftPage,
  attendance: ShiftAttendanceSummary,
): ShiftPage {
  return {
    ...page,
    shifts: page.shifts.map((shift) =>
      // Rosters list every volunteer. Leave those to the refetch.
      shift.id === attendance.shiftId &&
      "attendance" in shift &&
      !Array.isArray(shift.attendance)
        ? { ...shift, attendance }
        : shift,
    ),
  };
}

export function useCheckInMutation({ showSuccessToast = true } = {}) {
  const refresh = useRefreshShiftDetails();
  const queryClient = useQueryClient();
  return clientApi.shift.checkIn.useMutation({
    // Fail right away when offline. A check-in queued until the connection
    // returns could arrive after the window closes.
    networkMode: "always",
    onError: (error) => {
      if (isOutdated(error.data?.code)) void refresh();
    },
    onSuccess: async (attendance) => {
      if (showSuccessToast) toast.success("Checked in");
      // Once the window closes, a cached shift without attendance reads as
      // missed. Record the check-in now instead of waiting for the refetch, and
      // drop fetches that started before it.
      const rangeKey = [SHIFT_RANGE_KEY];
      const listKey = getQueryKey(clientApi.shift.list);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: rangeKey }),
        queryClient.cancelQueries({ queryKey: listKey }),
      ]);
      queryClient.setQueriesData<ShiftPage[]>({ queryKey: rangeKey }, (pages) =>
        pages?.map((page) => withAttendance(page, attendance)),
      );
      queryClient.setQueriesData<ShiftPage>(
        { queryKey: listKey },
        (page) => page && withAttendance(page, attendance),
      );
      void refresh();
    },
  });
}
