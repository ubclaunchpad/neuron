"use client";
import { toast } from "sonner";

import type * as React from "react";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CoverageStatus } from "@/models/api/coverage";
import type { CoverageListItem } from "@/components/coverage/list/coverage-page-context";
import { clientApi } from "@/trpc/client";
import { XIcon } from "lucide-react";

export function WithdrawCoverageButton({
  item,
  className,
  variant = "destructive-outline",
}: {
  item: Pick<CoverageListItem, "id" | "status"> & {
    requesterCheckedIn?: boolean;
  };
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const refresh = useRefreshShiftDetails();
  const { mutate: cancelCoverageRequest, isPending } =
    clientApi.coverage.cancelCoverageRequest.useMutation({
      onSuccess: () => {
        toast.success("Request withdrawn");
        void refresh();
      },
    });

  if (item.status !== CoverageStatus.open || item.requesterCheckedIn) {
    return null;
  }

  return (
    <ConfirmDialog
      title="Withdraw coverage request?"
      description="This will close your coverage request for this shift. Other volunteers will no longer be able to claim it."
      confirmLabel="Withdraw request"
      cancelLabel="Keep request"
      confirmVariant="destructive"
    >
      <Button
        variant={variant}
        className={className}
        pending={isPending}
        onClick={() =>
          cancelCoverageRequest({
            coverageRequestId: item.id,
          })
        }
      >
        <XIcon />
        <span>Withdraw</span>
      </Button>
    </ConfirmDialog>
  );
}
