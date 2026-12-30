"use client";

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
import { timeZoneSuffix } from "@/lib/time-zone";
import type { SingleShift } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import z from "zod";
import { FormTextareaField } from "../../form/FormTextarea";
import { useFieldErrors } from "../../form/use-field-errors";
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
  const { control, handleSubmit } = useForm({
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

  const errorAt = useFieldErrors(control, ["details", "category"]);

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

          <FormError errors={errorAt("details") ?? errorAt("category")} />
        </FormFieldController>

        <FormTextareaField
          control={control}
          name="comments"
          label="Additional comments"
          placeholder="Provide any additional information..."
          rows={3}
        />
      </FieldGroup>

      <FieldGroup>
        <FormCheckboxField
          control={control}
          name="ack"
          label="I understand that submitting this form does not guarantee that this shift will be covered."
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
  ({ shift }: { shift: SingleShift }) => {
    const modal = useModal();
    const timeZone = useDisplayTimeZone();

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
            <DialogTitle>Request Coverage for {shift.class.name}</DialogTitle>
            <DialogDescription>
              Request coverage for the {startTime} to {endTime} shift on {day}.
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
