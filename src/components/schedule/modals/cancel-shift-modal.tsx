"use client";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatTime, formatWeekdayDate } from "@/lib/date-format";
import { timeZoneSuffix } from "@/lib/time-zone";
import type { SingleShift } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useForm } from "react-hook-form";
import z from "zod";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "../use-refresh-shift-details";
import { FormTextareaField } from "../../form/FormTextarea";
import { FieldGroup } from "../../ui/field";

const ClassCancellationSchema = z.object({
  reason: z.string().trim(),
});
type ClassCancellationSchemaType = z.infer<typeof ClassCancellationSchema>;

function CancelShiftForm({
  onSubmit,
  isSubmitting,
  shiftLabel,
  editing,
  initialReason,
}: {
  onSubmit: (data: ClassCancellationSchemaType) => void;
  isSubmitting: boolean;
  shiftLabel: string;
  editing: boolean;
  initialReason: string;
}) {
  const form = useForm({
    resolver: zodResolver(ClassCancellationSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      reason: initialReason,
    },
  });

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FieldGroup>
        <FormTextareaField
          control={form.control}
          name="reason"
          label="Cancellation reason (optional)"
          placeholder="Visible to everyone on this shift"
          rows={5}
        />
      </FieldGroup>

      <DialogFooter>
        <DialogClose asChild>
          <Button size="sm" variant="outline" disabled={isSubmitting}>
            Close
          </Button>
        </DialogClose>
        {editing ? (
          <Button
            type="submit"
            size="sm"
            pending={isSubmitting}
            disabled={!form.formState.isDirty}
          >
            Save changes
          </Button>
        ) : (
          <ConfirmDialog
            title="Cancel this shift?"
            description={`This removes ${shiftLabel} from the schedule and cancels open and filled coverage. Attendance stays on the original shift. Assigned staff, requesters and covering volunteers will be emailed if the term is visible. This cannot be undone.`}
            confirmLabel="Cancel shift"
            cancelLabel="Keep shift"
            confirmVariant="destructive"
          >
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              pending={isSubmitting}
            >
              <X />
              Cancel shift
            </Button>
          </ConfirmDialog>
        )}
      </DialogFooter>
    </form>
  );
}

export const CancelShiftModal = NiceModal.create(
  ({ shift }: { shift: SingleShift }) => {
    const modal = useModal();
    const timeZone = useDisplayTimeZone();

    const refresh = useRefreshShiftDetails();
    const editing = shift.canceled;
    const onSuccess = async () => {
      toast.success(
        editing ? "Cancellation reason updated" : "Shift cancelled",
      );
      void modal.hide();
      await refresh();
    };
    const cancel = clientApi.shift.cancel.useMutation({ onSuccess });
    const edit = clientApi.shift.updateCancellationReason.useMutation({
      onSuccess,
    });
    const { mutate, isPending } = editing ? edit : cancel;

    const onSubmit = (formData: ClassCancellationSchemaType) => {
      mutate({ shiftId: shift.id, cancelReason: formData.reason });
    };

    // Format date/time text
    const day = formatWeekdayDate(shift.startAt, { timeZone });
    const startTime = formatTime(shift.startAt, { timeZone });
    const endTime = `${formatTime(shift.endAt, { timeZone })}${timeZoneSuffix(timeZone)}`;

    return (
      <Dialog
        open={modal.visible}
        onOpenChange={(open) => {
          if (!open && !isPending) void modal.hide();
        }}
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing
                ? "Edit cancellation reason"
                : `Cancel ${shift.class.name}`}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? `${shift.class.name}, ${startTime} to ${endTime} on ${day}. Changes are visible on the shift. No new notification will be sent.`
                : `Cancel only the ${startTime} to ${endTime} shift on ${day}.`}
            </DialogDescription>
          </DialogHeader>

          <CancelShiftForm
            key={`${shift.id}:${editing}:${shift.cancelReason ?? ""}`}
            editing={editing}
            initialReason={shift.cancelReason ?? ""}
            onSubmit={onSubmit}
            isSubmitting={isPending}
            shiftLabel={`the ${startTime} to ${endTime} ${shift.class.name} shift on ${day}`}
          />
        </DialogContent>
      </Dialog>
    );
  },
);
