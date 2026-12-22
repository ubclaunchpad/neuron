"use client";

import type * as React from "react";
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
  variant = "default",
  children = "Take shift",
}: {
  item: CoverageToTake;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  children?: React.ReactNode;
}) {
  if (
    item.status !== CoverageStatus.open ||
    item.shift.canceled ||
    item.requesterCheckedIn
  )
    return null;
  return (
    <Button
      variant={variant}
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
      {children}
    </Button>
  );
}
