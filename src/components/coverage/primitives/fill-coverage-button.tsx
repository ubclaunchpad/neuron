"use client";
import { toast } from "sonner";

import type * as React from "react";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

import { Button } from "@/components/ui/button";
import { CoverageStatus } from "@/models/api/coverage";
import type { CoverageListItem } from "@/components/coverage/list/coverage-page-context";
import { clientApi } from "@/trpc/client";

export function FillCoverageButton({
  item,
  className,
  variant = "default",
  children = "Take Shift",
}: {
  item: Pick<CoverageListItem, "id" | "status">;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  children?: React.ReactNode;
}) {
  const refresh = useRefreshShiftDetails();
  const { mutate: fillCoverageRequest, isPending } =
    clientApi.coverage.fillCoverageRequest.useMutation({
      onSuccess: () => {
        toast.success("Shift taken");
        void refresh();
      },
    });

  if (item.status !== CoverageStatus.open) {
    return null;
  }

  return (
    <ConfirmDialog
      title="Take this shift?"
      description="You will be assigned to cover this shift. The requesting volunteer will be notified."
      confirmLabel="Yes, take shift"
    >
      <Button
        onClick={() =>
          fillCoverageRequest({
            coverageRequestId: item.id,
          })
        }
        variant={variant}
        className={className}
        pending={isPending}
      >
        {children}
      </Button>
    </ConfirmDialog>
  );
}
