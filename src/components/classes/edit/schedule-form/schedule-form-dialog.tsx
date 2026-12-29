"use client";

import { useCallback, useEffect } from "react";
import { isSameTime } from "../schedule-changes";
import { normalizeAfter } from "../shifts-after-field";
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
import { ScheduleAdvancedDatesSection } from "./content/schedule-advanced-dates-section";
import { ScheduleRecurrenceFields } from "./content/schedule-recurrence-fields";
import {
  dayBefore,
  ScheduleTimeFields,
  type UpcomingMeetings,
} from "./content/schedule-time-fields";
import { LockedDates } from "./content/locked-dates";
import { ScheduleHolidaysSection } from "./content/schedule-holidays-section";
import { ScheduleUsersSection } from "./content/schedule-users-section";
import {
  datesFrom,
  scheduleEditSchemaFor,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
  type TermDates,
} from "./schema";
import { useCurrentTime } from "@/hooks/use-current-time";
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
    const { control, handleSubmit, reset, setValue } = useForm({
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

    const onSubmit = useCallback(
      async (data: ScheduleEditSchemaOutput) => {
        if (!upcoming) modal.resolve(data);
        else {
          const { next, later, dates } = upcoming;
          const sameTime = isSameTime(data, {
            localStartTime: next.start,
            localEndTime: next.end,
          });
          // Without a new time, a date only means keeping the current one past
          // a change that was already planned.
          const keeps = !!later && data.timeAfter === dayBefore(dates, later);
          modal.resolve({
            ...data,
            timeAfter:
              sameTime && !keeps
                ? undefined
                : normalizeAfter(dates, data.timeAfter),
          });
        }
        await modal.hide();
      },
      [modal, upcoming],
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
                ruleType={ruleType}
                today={today}
                disabled={locked}
              />
              <ScheduleTimeFields
                control={control}
                setValue={setValue}
                initial={initial}
                upcoming={upcoming}
              />
              <FieldSeparator />
              <ScheduleUsersSection control={control} />
              <FieldSeparator />
              <ScheduleHolidaysSection
                control={control}
                today={today}
                disabled={locked}
              />
              <FieldSeparator />
              {locked ? (
                <LockedDates
                  termId={termId}
                  start={initial.effectiveStart ?? undefined}
                  end={upcoming.until ?? initial.effectiveEnd ?? undefined}
                />
              ) : (
                <ScheduleAdvancedDatesSection
                  control={control}
                  termDates={datesIn(tzid)}
                  today={today}
                  defaultOpen={
                    Boolean(initial.effectiveStart) ||
                    Boolean(initial.effectiveEnd)
                  }
                />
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
