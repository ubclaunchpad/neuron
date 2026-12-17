"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ShiftStatus, type SingleShift } from "@/models/shift";
import NiceModal from "@ebay/nice-modal-react";
import { X } from "lucide-react";
import { CancelShiftModal } from "./modals/cancel-shift-modal";

export function CancelShiftButton({
  shift,
  className,
}: {
  shift: SingleShift;
  className?: string;
}) {
  if (shift.status !== ShiftStatus.scheduled) {
    return null;
  }

  return (
    <Button
      variant="destructive-outline"
      onClick={() => NiceModal.show(CancelShiftModal, { shift })}
    >
      <X aria-hidden />
      Cancel
    </Button>
  );
}
