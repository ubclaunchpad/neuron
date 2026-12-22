import { useQueryClient } from "@tanstack/react-query";
import { clientApi } from "@/trpc/client";
export function useRefreshShiftDetails() {
  const api = clientApi.useUtils();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      api.shift.invalidate(),
      api.attendance.invalidate(),
      api.coverage.invalidate(),
      queryClient.invalidateQueries({ queryKey: ["shift-range"] }),
    ]);
}
