"use client";

import { useCallback, useEffect } from "react";
import { useForm } from "react-hook-form";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScheduleAdvancedDatesSection } from "./content/schedule-advanced-dates-section";
import { ScheduleRecurrenceFields } from "./content/schedule-recurrence-fields";
import { ScheduleHolidaysSection } from "./content/schedule-holidays-section";
import { ScheduleUsersSection } from "./content/schedule-users-section";
import {
  scheduleEditSchemaFor,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
  type TermDates,
} from "./schema";
import { FormInputField } from "@/components/form/FormInput";

export const ScheduleFormDialog = NiceModal.create(
  ({
    initial,
    isEditing,
    published = false,
    termDates,
  }: {
    initial: ScheduleEditSchemaInput;
    isEditing?: boolean;
    published?: boolean;
    termDates?: TermDates;
  }) => {
    const modal = useModal();
    const { control, handleSubmit, reset } = useForm({
      resolver: zodResolver(scheduleEditSchemaFor(termDates)),
      values: initial,
      mode: "onSubmit",
      reValidateMode: "onChange",
    });

    // Reset the form on open
    useEffect(() => {
      if (modal.visible) reset(initial);
    }, [initial, reset, modal.visible]);

    const onSubmit = useCallback(
      async (data: ScheduleEditSchemaOutput) => {
        modal.resolve(data);
        await modal.hide();
      },
      [modal],
    );

    return (
      <Dialog
        open={modal.visible}
        onOpenChange={async (open) => {
          if (open) {
            await modal.show();
          } else {
            modal.reject();
            await modal.hide();
          }
        }}
        // Unmount after the close animation so the next open starts fresh.
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <DialogContent asChild className="sm:max-w-150">
          <form onSubmit={handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>
                {isEditing ? "Edit schedule" : "New schedule"}
              </DialogTitle>
              <DialogDescription>
                Set when this schedule repeats and who staffs it.
              </DialogDescription>
            </DialogHeader>

            {/* Reads as one sentence: how often, on which days, at what time,
                then who staffs it. Wrapper fieldsets that only carried an
                aria-label are gone; each control keeps its own label. */}
            <FieldGroup>
              <ScheduleRecurrenceFields control={control} initial={initial} />
              <div className="grid grid-cols-2 gap-x-4">
                <FormInputField
                  control={control}
                  name="localStartTime"
                  type="time"
                  label="Start time"
                  required
                />
                <FormInputField
                  control={control}
                  name="localEndTime"
                  type="time"
                  label="End time"
                  required
                />
              </div>
              <FieldSeparator />
              <ScheduleUsersSection control={control} />
              <FieldSeparator />
              <ScheduleHolidaysSection
                control={control}
                published={published}
              />{" "}
              <FieldSeparator />
              <ScheduleAdvancedDatesSection
                control={control}
                termDates={termDates}
                defaultOpen={
                  Boolean(initial.effectiveStart) ||
                  Boolean(initial.effectiveEnd)
                }
              />
            </FieldGroup>

            <DialogFooter>
              <DialogClose render={<Button size="sm" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="submit" size="sm">
                Done
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    );
  },
);
