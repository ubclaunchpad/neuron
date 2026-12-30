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
import { useModalDialog } from "@/hooks/use-modal-dialog";
import type { EndedSchedule } from "@/models/api/class";
import { normalizeAfter } from "./schedule-changes";
import { ShiftsAfterField } from "./shifts-after-field";

export type Cancellation = Omit<EndedSchedule, "id">;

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
    const dialogProps = useModalDialog(false, () => modal.resolve());

    return (
      <Dialog {...dialogProps}>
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
              onClick={() => {
                modal.resolve({
                  after: normalizeAfter(dates, after),
                  reason: reason.trim() || undefined,
                } satisfies Cancellation);
                void modal.hide();
              }}
            >
              Cancel shifts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  },
);
