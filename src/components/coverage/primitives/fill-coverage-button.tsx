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

  if (item.hasScheduleConflict) {
    return (
      <SimpleTooltip content="Overlaps with another shift on your schedule">
        <span className="inline-flex">
          <Button variant="outline" className={className} disabled>
            <Plus aria-hidden />
            Cover
          </Button>
        </span>
      </SimpleTooltip>
    );
  }

  return (
    <Button
      variant="outline"
      className={className}
      onClick={() => void NiceModal.show(TakeShiftModal, { item })}
    >
      <Plus aria-hidden />
      Cover
    </Button>
  );
}
