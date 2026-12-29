"use client";

import { useCallback, useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { FormFieldController } from "@/components/form/FormField";
import { FormFieldLayout } from "@/components/form/FormLayout";
import { TimeZoneCombobox } from "@/components/time-zone-combobox";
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
import { FormDateInputField } from "@/components/form/FormDatePicker";
import { FormInputField } from "@/components/form/FormInput";
import { useCurrentTime } from "@/hooks/use-current-time";
import { isoDateToJSDate } from "@/lib/temporal-conversions";
import { isTimeZone } from "@/lib/time-zone";

export const ScheduleFormDialog = NiceModal.create(
  ({
    initial,
    isEditing,
    published = false,
    ending = false,
    termDates,
  }: {
    initial: ScheduleEditSchemaInput;
    isEditing?: boolean;
    published?: boolean;
    ending?: boolean;
    termDates?: TermDates;
  }) => {
    const modal = useModal();
    const { control, handleSubmit, reset } = useForm({
      resolver: zodResolver(scheduleEditSchemaFor(termDates, published)),
      values: initial,
      mode: "onSubmit",
      reValidateMode: "onChange",
    });

    const ruleType = useWatch({
      control,
      name: "rule.type",
      defaultValue: initial.rule.type,
    });
    const tzid = useWatch({
      control,
      name: "tzid",
      defaultValue: initial.tzid,
    });
    const now = useCurrentTime();
    // An older browser may not know a saved zone.
    const today = isTimeZone(tzid)
      ? isoDateToJSDate(now.toZonedDateTimeISO(tzid).toPlainDate().toString())
      : undefined;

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
                {ending
                  ? "This schedule already has a stop date. Edit the upcoming schedule to change its times."
                  : published
                    ? initial.id
                      ? "Changing times, time zone or recurrence replaces this schedule from the effective date. Changing only the last day keeps meetings in the shared date range. Staffing and holidays carry over. Cancelled dates stay cancelled."
                      : "This separate schedule starts on the class effective date. It has its own staffing, holidays and cancellations."
                    : "Set when this schedule repeats and who staffs it."}
                {published && !ending && ruleType === "single" && (
                  <>
                    {" "}
                    Holidays and previously cancelled dates won’t create shifts.
                    {initial.id &&
                      " To keep existing meetings and coverage, add a separate schedule or choose an effective date after the last meeting you want to keep."}
                  </>
                )}
              </DialogDescription>
            </DialogHeader>

            {/* Reads as one sentence: how often, on which days, at what time,
                then who staffs it. Wrapper fieldsets that only carried an
                aria-label are gone; each control keeps its own label. */}
            <FieldGroup>
              {!ending && (
                <>
                  <ScheduleRecurrenceFields
                    control={control}
                    ruleType={ruleType}
                    today={today}
                  />
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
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
                    <FormFieldController control={control} name="tzid">
                      {({ value, onChange, onBlur, id, ...field }) => (
                        <FormFieldLayout
                          label="Time zone"
                          required
                          className="col-span-2 sm:col-span-1"
                        >
                          <TimeZoneCombobox
                            id={id}
                            value={value}
                            onValueChange={onChange}
                            onBlur={onBlur}
                            aria-invalid={field["aria-invalid"]}
                          />
                        </FormFieldLayout>
                      )}
                    </FormFieldController>
                  </div>
                  <FieldSeparator />
                </>
              )}
              <ScheduleUsersSection control={control} />
              <FieldSeparator />
              <ScheduleHolidaysSection
                control={control}
                published={published}
                today={today}
              />
              {!ending && (
                <>
                  <FieldSeparator />
                  {published ? (
                    <FormDateInputField
                      control={control}
                      clearable
                      name="effectiveEnd"
                      calendarProps={{ today }}
                      label="Last day (optional)"
                      clearLabel="Clear last day"
                      fallbackDate={termDates?.end}
                      placeholder="Term end"
                    />
                  ) : (
                    <ScheduleAdvancedDatesSection
                      control={control}
                      termDates={termDates}
                      today={today}
                      defaultOpen={
                        Boolean(initial.effectiveStart) ||
                        Boolean(initial.effectiveEnd)
                      }
                    />
                  )}
                </>
              )}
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
