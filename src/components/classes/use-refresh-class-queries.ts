import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { clientApi } from "@/trpc/client";

/** A class or term change reshapes its shifts and coverage; refresh them all. */
export function useRefreshClassQueries() {
  const apiUtils = clientApi.useUtils();
  const refreshShifts = useRefreshShiftDetails();

  return () => Promise.all([apiUtils.term.invalidate(), refreshShifts()]);
}
