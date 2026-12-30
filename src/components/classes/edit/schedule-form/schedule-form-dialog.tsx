"use client";

import { useEffect } from "react";
import { settleTimeAfter, type UpcomingMeetings } from "../schedule-changes";
import { useForm, useWatch } from "react-hook-form";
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
import { ScheduleDateFields } from "./content/schedule-date-fields";
import { ScheduleRecurrenceFields } from "./content/schedule-recurrence-fields";
import { ScheduleTimeFields } from "./content/schedule-time-fields";
import { LockedDates } from "./content/locked-dates";
import { ScheduleHolidaysSection } from "./content/schedule-holidays-section";
import { ScheduleOverridesSection } from "./content/schedule-overrides-section";
import { ScheduleUsersSection } from "./content/schedule-users-section";
import {
  datesFrom,
  scheduleEditSchemaFor,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
  type TermDates,
} from "./schema";
import { useCurrentTime } from "@/hooks/use-current-time";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { isoDateToJSDate } from "@/lib/temporal-conversions";
import { isTimeZone } from "@/lib/time-zone";

export const ScheduleFormDialog = NiceModal.create(
  ({
    initial,
    isEditing,
    published = false,
    upcoming,
    termId,
    termDates,
  }: {
    initial: ScheduleEditSchemaInput;
    isEditing?: boolean;
    published?: boolean;
    /** Set for a published schedule. Its days and time zone are settled. Only its time and staff can change. */
    upcoming?: UpcomingMeetings;
    termId?: string;
    termDates?: TermDates;
  }) => {
    const modal = useModal();
    const dialogProps = useModalDialog(false, () => modal.reject());
    const locked = upcoming !== undefined;
    const now = useCurrentTime();
    // An older browser may not know a saved zone.
    const todayIn = (timeZone: string) =>
      isTimeZone(timeZone)
        ? now.toZonedDateTimeISO(timeZone).toPlainDate().toString()
        : undefined;
    const datesIn = (timeZone: string) =>
      published && termDates
        ? datesFrom(todayIn(timeZone), termDates)
        : termDates;
    const { control, clearErrors, handleSubmit, reset, setValue } = useForm({
      resolver: (values, context, options) =>
        zodResolver(
          scheduleEditSchemaFor(locked ? undefined : datesIn(values.tzid)),
        )(values, context, options),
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
    const today = isoDateToJSDate(todayIn(tzid));

    // Reset the form on open
    useEffect(() => {
      if (modal.visible) reset(initial);
    }, [initial, reset, modal.visible]);

    const onSubmit = async (data: ScheduleEditSchemaOutput) => {
      modal.resolve(
        upcoming
          ? { ...data, timeAfter: settleTimeAfter(upcoming, data) }
          : data,
      );
      await modal.hide();
    };

    return (
      <Dialog {...dialogProps}>
        <DialogContent asChild className="sm:max-w-150">
          <form onSubmit={handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>
                {isEditing ? "Edit schedule" : "New schedule"}
              </DialogTitle>
              <DialogDescription>
                {locked
                  ? "The days and time zone are set now that this class is published. To change them, cancel the remaining shifts and add a new schedule."
                  : published
                    ? "Set when this schedule repeats and who staffs it. Its shifts are added when you save the class."
                    : "Set when this schedule repeats and who staffs it."}
              </DialogDescription>
            </DialogHeader>

            {/* Reads as one sentence: how often, on which days, at what time,
                then who staffs it. Wrapper fieldsets that only carried an
                aria-label are gone; each control keeps its own label. */}
            <FieldGroup>
              <ScheduleRecurrenceFields
                control={control}
                clearErrors={clearErrors}
                ruleType={ruleType}
                today={today}
                disabled={locked}
              />
              <ScheduleTimeFields
                control={control}
                setValue={setValue}
                upcoming={upcoming}
              />
              <FieldSeparator />
              <ScheduleUsersSection control={control} />
              <FieldSeparator />
              <ScheduleOverridesSection
                control={control}
                locked={locked}
                defaultOpen={
                  Boolean(initial.effectiveStart) ||
                  Boolean(initial.effectiveEnd) ||
                  Boolean(upcoming?.until) ||
                  Boolean(initial.holidays?.length)
                }
              >
                {locked ? (
                  <LockedDates
                    termId={termId}
                    start={initial.effectiveStart ?? undefined}
                    end={upcoming.until ?? initial.effectiveEnd ?? undefined}
                  />
                ) : (
                  <ScheduleDateFields
                    control={control}
                    termDates={datesIn(tzid)}
                    today={today}
                  />
                )}
                <ScheduleHolidaysSection
                  control={control}
                  today={today}
                  disabled={locked}
                />
              </ScheduleOverridesSection>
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
