"use client";

import { useDetailPanel } from "@/components/ui/detail-panel";
import NiceModal from "@ebay/nice-modal-react";
import { Ban, SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { WithPermission } from "@/components/utils/with-permission";
import type { SingleShift } from "@/models/shift";
import { CancelShiftModal } from "./modals/cancel-shift-modal";

export function CancelShiftButton({ shift }: { shift: SingleShift }) {
  const detail = useDetailPanel();
  const editing = shift.canceled;
  const label = editing ? "Edit cancellation reason" : "Cancel shift";
  return (
    <WithPermission permissions={{ permission: { shifts: ["cancel"] } }}>
      <SimpleTooltip content={label}>
        <Button
          variant={editing ? "ghost-muted" : "ghost-destructive"}
          size={editing ? "icon-xs" : "icon-sm"}
          aria-label={label}
          onClick={(event) =>
            NiceModal.show(CancelShiftModal, {
              shift,
              returnFocus: detail?.returnFocusFor(event.currentTarget),
            })
          }
        >
          {editing ? <SquarePen aria-hidden /> : <Ban aria-hidden />}
        </Button>
      </SimpleTooltip>
    </WithPermission>
  );
}
