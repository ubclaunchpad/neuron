import { toast } from "sonner";
import { clientApi } from "@/trpc/client";
import { isOutdated } from "@/trpc/error-message";
import { useRefreshShiftDetails } from "./use-refresh-shift-details";

export function useCheckInMutation({ showSuccessToast = true } = {}) {
  const refresh = useRefreshShiftDetails();
  return clientApi.shift.checkIn.useMutation({
    onError: (error) => {
      if (isOutdated(error.data?.code)) void refresh();
    },
    onSuccess: () => {
      if (showSuccessToast) toast.success("Checked in");
      void refresh();
    },
  });
}
