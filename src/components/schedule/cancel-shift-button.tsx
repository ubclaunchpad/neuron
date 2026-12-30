"use client";

import { IconButton } from "@/components/ui/icon-button";
import NiceModal from "@ebay/nice-modal-react";
import { CalendarX2, SquarePen } from "lucide-react";
import { WithPermission } from "@/components/utils/with-permission";
import type { SingleShift } from "@/models/shift";
import { CancelShiftModal } from "./modals/cancel-shift-modal";

export function CancelShiftButton({ shift }: { shift: SingleShift }) {
  const editing = shift.canceled;
  const label = editing ? "Edit cancellation reason" : "Cancel shift";
  return (
    <WithPermission permissions={{ permission: { shifts: ["cancel"] } }}>
      <IconButton
        label={label}
        variant={editing ? "ghost-muted" : "ghost-destructive"}
        size={editing ? "icon-xs" : "icon-sm"}
        onClick={() => NiceModal.show(CancelShiftModal, { shift })}
      >
        {editing ? <SquarePen aria-hidden /> : <CalendarX2 aria-hidden />}
      </IconButton>
    </WithPermission>
  );
}
