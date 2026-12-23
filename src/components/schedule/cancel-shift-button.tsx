"use client";

import NiceModal from "@ebay/nice-modal-react";
import { Ban, SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { WithPermission } from "@/components/utils/with-permission";
import type { SingleShift } from "@/models/shift";
import { CancelShiftModal } from "./modals/cancel-shift-modal";

export function CancelShiftButton({
  shift,
  timeZone,
}: {
  shift: SingleShift;
  timeZone?: string;
}) {
  const editing = shift.canceled;
  const label = editing ? "Edit cancellation reason" : "Cancel shift";
  return (
    <WithPermission permissions={{ permission: { shifts: ["cancel"] } }}>
      <SimpleTooltip content={label}>
        <Button
          variant={editing ? "ghost-muted" : "ghost-destructive"}
          size={editing ? "icon-xs" : "icon-sm"}
          aria-label={label}
          onClick={() => NiceModal.show(CancelShiftModal, { shift, timeZone })}
        >
          {editing ? <SquarePen aria-hidden /> : <Ban aria-hidden />}
        </Button>
      </SimpleTooltip>
    </WithPermission>
  );
}
