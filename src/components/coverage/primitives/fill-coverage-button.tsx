"use client";

import { Plus } from "lucide-react";
import NiceModal from "@ebay/nice-modal-react";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { CoverageStatus } from "@/models/api/coverage";
import {
  TakeShiftModal,
  type CoverageToTake,
} from "../modals/take-shift-modal";

export function FillCoverageButton({
  item,
  className,
  tooltipAlign,
}: {
  item: CoverageToTake;
  className?: string;
  tooltipAlign?: React.ComponentProps<typeof SimpleTooltip>["align"];
}) {
  if (
    item.status !== CoverageStatus.open ||
    item.shift.canceled ||
    item.requesterCheckedIn
  )
    return null;

  const hasConflict = Boolean(item.hasScheduleConflict);

  return (
    <SimpleTooltip
      align={tooltipAlign}
      content={
        hasConflict ? "Overlaps with another shift on your schedule" : undefined
      }
    >
      <Button
        variant="outline"
        className={className}
        disabled={hasConflict}
        focusableWhenDisabled={hasConflict}
        onClick={() => void NiceModal.show(TakeShiftModal, { item })}
      >
        <Plus aria-hidden />
        Cover
      </Button>
    </SimpleTooltip>
  );
}
