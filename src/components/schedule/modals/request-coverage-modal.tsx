"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";

import { FormCheckboxField } from "@/components/form/FormCheckbox";
import { FormFieldController } from "@/components/form/FormField";
import { FormError, FormLabel } from "@/components/form/FormLayout";
import { FormSelectField } from "@/components/form/FormSelect";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectItem } from "@/components/ui/select";
import { formatTime, formatWeekdayDate } from "@/lib/date-format";
import {
  CoverageRequestCategory,
  CoverageRequestCategoryEnum,
} from "@/models/api/coverage";
import type { SingleShift } from "@/models/shift";
import { clientApi } from "@/trpc/client";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import z from "zod";
import { FormTextareaField } from "../../form/FormTextarea";
import { FieldGroup } from "../../ui/field";

const RequestCoverageSchema = z.object({
  category: z
    .string("Please select a reason for the request.")
    .min(1, "Please select a reason for the request.")
    .pipe(CoverageRequestCategoryEnum),
  details: z.string().nonempty("Please fill out this field."),
  comments: z.string().optional(),
  ack: z.boolean().pipe(
    z.literal(true, {
      error:
        "Please acknowledge the statement before the form can be submitted",
    }),
  ),
});
type RequestCoverageSchemaType = z.infer<typeof RequestCoverageSchema>;

function RequestCoverageSchemaForm({
  onSubmit,
  onCancel,
  isSubmitting,
}: {
  onSubmit: (data: RequestCoverageSchemaType) => void;
  isSubmitting: boolean;
  onCancel?: () => void;
}) {
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(RequestCoverageSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      category: "",
      details: "",
      comments: "",
      ack: false,
    },
  });

  return (
    <form className="flex flex-col gap-7" onSubmit={handleSubmit(onSubmit)}>
      <FieldGroup>
        <FormFieldController control={control} name="category">
          <FormLabel required>Why are you requesting this absence?</FormLabel>
          <FormSelectField
            control={control}
            name="category"
            label="Category"
            placeholder="Select category"
            orientation="horizontal"
            hideErrors
          >
            {CoverageRequestCategory.getSelectOptions().map(({ id, label }) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </FormSelectField>

          <FormTextareaField
            control={control}
            name="details"
            placeholder="Enter the reason for requesting coverage..."
            rows={5}
            hideErrors
          />

          <FormError errors={errors.details ?? errors.category} />
        </FormFieldController>

        <FormTextareaField
          control={control}
          name="comments"
          label="Additionally Comments"
          placeholder="Provide any additional information..."
          rows={3}
        />
      </FieldGroup>

      <FieldGroup>
        <FormCheckboxField
          control={control}
          name="ack"
          label="By checking this box I acknowledge that submitting form does not guarantee that this shift will be covered."
        />
      </FieldGroup>

      <DialogFooter>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onCancel?.()}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" pending={isSubmitting}>
          Request Coverage
        </Button>
      </DialogFooter>
    </form>
  );
}

export const RequestCoverageModal = NiceModal.create(
  ({
    shift,
    returnFocus,
  }: {
    shift: SingleShift;
    returnFocus?: (committed?: boolean) => HTMLElement | null;
  }) => {
    const modal = useModal();
    const committed = useRef(false);

    const refresh = useRefreshShiftDetails();
    const { mutate: requestCoverage, isPending } =
      clientApi.coverage.requestCoverage.useMutation({
        onError: (error) => {
          if (
            ["BAD_REQUEST", "NOT_FOUND", "CONFLICT", "FORBIDDEN"].includes(
              error.data?.code ?? "",
            )
          ) {
            void refresh();
            void modal.hide();
          }
        },
        onSuccess: () => {
          committed.current = true;
          toast.success("Coverage requested");
          void refresh();
          void modal.hide();
        },
      });

    const onSubmit = (formData: RequestCoverageSchemaType) => {
      requestCoverage({
        shiftId: shift.id,
        category: formData.category,
        details: formData.details,
        comments: formData.comments,
      });
    };

    // Format date/time text
    const day = formatWeekdayDate(shift.startAt);
    const startTime = formatTime(shift.startAt);
    const endTime = formatTime(shift.endAt);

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
        <DialogContent
          finalFocus={() => returnFocus?.(committed.current) ?? true}
        >
          <DialogHeader>
            <DialogTitle>Request Coverage for {shift.class.name}</DialogTitle>
            <DialogDescription>
              Request coverage for {day}, from {startTime} to {endTime}.
            </DialogDescription>
          </DialogHeader>

          <RequestCoverageSchemaForm
            key={shift.id}
            onSubmit={onSubmit}
            isSubmitting={isPending}
            onCancel={() => modal.hide()}
          />
        </DialogContent>
      </Dialog>
    );
  },
);
