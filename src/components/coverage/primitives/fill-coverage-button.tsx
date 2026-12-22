"use client";

import { Plus } from "lucide-react";
import NiceModal from "@ebay/nice-modal-react";
import { Button } from "@/components/ui/button";
import { CoverageStatus } from "@/models/api/coverage";
import {
  TakeShiftModal,
  type CoverageToTake,
} from "../modals/take-shift-modal";

export function FillCoverageButton({
  item,
  className,
}: {
  item: CoverageToTake;
  className?: string;
}) {
  if (
    item.status !== CoverageStatus.open ||
    item.shift.canceled ||
    item.requesterCheckedIn
  )
    return null;
  return (
    <Button
      variant="outline"
      className={className}
      onClick={(event) => {
        const trigger = event.currentTarget;
        const aside = trigger.closest<HTMLElement>('[data-slot="page-aside"]');
        void NiceModal.show(TakeShiftModal, {
          item,
          returnFocus: () =>
            trigger.isConnected ? trigger : aside?.isConnected ? aside : null,
        });
      }}
    >
      <Plus aria-hidden />
      Cover
    </Button>
  );
}
