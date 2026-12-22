import { clientApi } from "@/trpc/client";
import { useQueryClient } from "@tanstack/react-query";

export function useRefreshClassQueries() {
  const queryClient = useQueryClient();
  const apiUtils = clientApi.useUtils();

  return () =>
    Promise.all([
      apiUtils.class.invalidate(),
      apiUtils.shift.invalidate(),
      apiUtils.attendance.invalidate(),
      apiUtils.coverage.invalidate(),
      queryClient.invalidateQueries({ queryKey: ["shift-range"] }),
    ]);
}
