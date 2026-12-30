import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { clientApi } from "@/trpc/client";

/**
 * Refreshes every view of an account after it is verified or rejected, which
 * moves it between the pending and member lists. Classes, shifts and coverage
 * name the people assigned to them, so they refresh too, but only the account's
 * own views are awaited.
 */
export function useRefreshUser() {
  const apiUtils = clientApi.useUtils();
  const refreshShifts = useRefreshShiftDetails();

  return (userId: string) => {
    void refreshShifts();
    return Promise.all([
      apiUtils.user.byId.invalidate({ userId }),
      apiUtils.user.list.invalidate(),
      apiUtils.user.verificationCount.invalidate(),
    ]);
  };
}
