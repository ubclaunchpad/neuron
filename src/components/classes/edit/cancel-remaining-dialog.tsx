"use client";

import { useId, useState } from "react";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { normalizeAfter } from "./schedule-changes";
import { ShiftsAfterField } from "./shifts-after-field";

export type Cancellation = {
  /** The last day to keep. Without one, every shift left is cancelled. */
  after?: string;
  reason?: string;
};

/** Asks when and why a published schedule stops. Resolves empty if dismissed. */
export const CancelRemainingDialog = NiceModal.create(
  ({
    label,
    dates,
    today,
    initial,
  }: {
    label: string;
    /** Days of the shifts still to start, in order. */
    dates: string[];
    today: string;
    initial?: Cancellation;
  }) => {
    const modal = useModal();
    const id = useId();
    const [after, setAfter] = useState(initial?.after);
    const [reason, setReason] = useState(initial?.reason ?? "");
    const finish = (result?: Cancellation) => {
      modal.resolve(result);
      void modal.hide();
    };

    return (
      <Dialog
        open={modal.visible}
        onOpenChange={(open) => {
          if (!open) finish();
        }}
        // Unmount after the close animation so the next open starts fresh.
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <DialogContent className="sm:max-w-110">
          <DialogHeader>
            <DialogTitle>Cancel remaining shifts</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <ShiftsAfterField
              action="cancel"
              dates={dates}
              today={today}
              value={after}
              onChange={setAfter}
            />
            <Field>
              <FieldLabel htmlFor={id}>
                Cancellation reason (optional)
              </FieldLabel>
              <Textarea
                id={id}
                rows={4}
                placeholder="Visible to everyone on these shifts"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose render={<Button size="sm" variant="outline" />}>
              Keep shifts
            </DialogClose>
            <Button
              size="sm"
              variant="destructive"
              onClick={() =>
                finish({
                  after: normalizeAfter(dates, after),
                  reason: reason.trim() || undefined,
                })
              }
            >
              Cancel shifts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  },
);
