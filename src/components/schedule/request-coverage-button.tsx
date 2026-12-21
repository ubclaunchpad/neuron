"use client";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CoverageStatus } from "@/models/api/coverage";
import { ShiftStatus } from "@/models/shift";
import type { SingleShiftWithPersonalContext } from "@/models/shift";
import { clientApi } from "@/trpc/client";
import NiceModal from "@ebay/nice-modal-react";
import { RequestCoverageModal } from "./modals/request-coverage-modal";
import { UserXIcon, XIcon } from "lucide-react";
import type { ComponentProps } from "react";

export function RequestCoverageButton({
  shift,
  className,
  compact = false,
  withdrawVariant = "destructive-outline",
}: {
  shift: SingleShiftWithPersonalContext;
  className?: string;
  compact?: boolean;
  withdrawVariant?: ComponentProps<typeof Button>["variant"];
}) {
  const refresh = useRefreshShiftDetails();
  const { mutate: cancelCoverageRequest, isPending: isCancelling } =
    clientApi.coverage.cancelCoverageRequest.useMutation({
      onSuccess: () => {
        toast.success("Request withdrawn");
        void refresh();
      },
    });

  if (
    !shift.coverageRequest ||
    (compact && shift.coverageRequest.status === CoverageStatus.resolved) ||
    shift.coverageRequest.status === CoverageStatus.withdrawn
  ) {
    // The server rejects requests for cancelled or started shifts, so only
    // offer one while the shift is still scheduled.
    if (shift.status !== ShiftStatus.scheduled) return null;

    return (
      <Button
        variant={compact ? "ghost" : "outline"}
        size={compact ? "sm" : "default"}
        className={className}
        onClick={() => NiceModal.show(RequestCoverageModal, { shift })}
      >
        {!compact && <UserXIcon />}
        <span>Request coverage</span>
      </Button>
    );
  }

  if (shift.coverageRequest.status === CoverageStatus.open) {
    return (
      <ConfirmDialog
        title="Withdraw coverage request?"
        description="This will close your coverage request for this shift. Other volunteers will no longer be able to claim it."
        confirmLabel="Withdraw request"
        cancelLabel="Keep request"
        confirmVariant="destructive"
      >
        <Button
          variant={withdrawVariant}
          className={className}
          pending={isCancelling}
          onClick={() =>
            cancelCoverageRequest({
              coverageRequestId: shift.coverageRequest!.id,
            })
          }
        >
          <XIcon />
          <span>Withdraw coverage request</span>
        </Button>
      </ConfirmDialog>
    );
  }

  // Nothing to show
  return null;
}
