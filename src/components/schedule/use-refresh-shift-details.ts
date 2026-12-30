import { useQueryClient } from "@tanstack/react-query";
import { clientApi } from "@/trpc/client";
import { SHIFT_RANGE_KEY } from "./hooks/use-shift-range";

/** Refreshes every view of shifts, including the classes and coverage they carry. */
export function useRefreshShiftDetails() {
  const api = clientApi.useUtils();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      api.shift.invalidate(),
      api.class.invalidate(),
      api.coverage.invalidate(),
      queryClient.invalidateQueries({ queryKey: [SHIFT_RANGE_KEY] }),
    ]);
}
