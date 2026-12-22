import { toast } from "sonner";
import { clientApi } from "@/trpc/client";
import { useRefreshShiftDetails } from "./use-refresh-shift-details";

export function useCheckInMutation({ showSuccessToast = true } = {}) {
  const refresh = useRefreshShiftDetails();
  return clientApi.shift.checkIn.useMutation({
    onError: (error) => {
      if (
        ["BAD_REQUEST", "NOT_FOUND", "CONFLICT", "FORBIDDEN"].includes(
          error.data?.code ?? "",
        )
      )
        void refresh();
    },
    onSuccess: () => {
      if (showSuccessToast) toast.success("Checked in");
      void refresh();
    },
  });
}
