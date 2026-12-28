import { FormDateInputField } from "@/components/form/FormDatePicker";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import {
  formatScheduleRecurrence,
  formatTimeRange,
  joinWithSeparators,
} from "@/lib/schedule-fmt";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { useCurrentTime } from "@/hooks/use-current-time";
import { formatDate } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { isoDateToJSDate } from "@/lib/temporal-conversions";
import NiceModal from "@ebay/nice-modal-react";
import {
  Calendar,
  Copy,
  Ellipsis,
  SquarePen,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useWatch, useFieldArray } from "react-hook-form";
import { ScheduleFormDialog } from "../schedule-form/schedule-form-dialog";
import {
  ScheduleEditSchema,
  type ScheduleEditSchemaOutput,
} from "../schedule-form/schema";
import { useClassForm } from "../class-form-provider";
import { buildEmptySchedule, scheduleOutputToFormValues } from "../utils";
import { timeZoneLabel } from "@/lib/time-zone";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { tryCatch } from "@/lib/try-catch";
import { clientApi } from "@/trpc/client";

export function ClassSchedulesSection() {
  const {
    form: { control, getValues, setValue },
    editingClass,
    termId,
  } = useClassForm();
  const timeZone = useDisplayTimeZone();
  const now = useCurrentTime();
  const isClassPublished = editingClass?.published ?? false;
  const savedSchedules = new Map(editingClass?.schedules.map((s) => [s.id, s]));
  const ending = useWatch({ control, name: "endedSchedules" }) ?? [];
  const changeFrom = useWatch({ control, name: "changeFrom" });
  const [removingIndex, setRemovingIndex] = useState<number | null>(null);
  // Usually cached by the class list; without it the dialog just shows
  // generic "Term start/end" placeholders.
  const { data: term } = clientApi.term.byId.useQuery(
    { termId: termId ?? "" },
    { enabled: !!termId },
  );

  const {
    fields: schedules,
    append: addSchedule,
    insert: insertSchedule,
    update: replaceSchedule,
    remove: removeSchedule,
  } = useFieldArray({
    control,
    name: "schedules",
    keyName: "key",
  });

  async function openSchedule(index?: number) {
    const initial =
      index === undefined
        ? buildEmptySchedule(timeZone)
        : getValues(`schedules.${index}`);
    const saved = initial.id ? savedSchedules.get(initial.id) : undefined;
    const result = await tryCatch<ScheduleEditSchemaOutput>(
      NiceModal.show(ScheduleFormDialog, {
        initial,
        isEditing: index !== undefined,
        published: isClassPublished,
        ending: !!saved?.endedFrom,
        termDates: term && {
          start: saved ? term.startDate : (changeFrom ?? term.startDate),
          end: term.endDate,
        },
      }),
    );
    if (result.hasError) return;
    const values = scheduleOutputToFormValues(result.data);
    if (index === undefined) addSchedule(values);
    else replaceSchedule(index, values);
  }

  function handleDuplicateSchedule(index: number) {
    const { id: _id, ...copy } = getValues(`schedules.${index}`);
    if (isClassPublished) copy.effectiveStart = undefined;
    insertSchedule(index, copy);
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Schedules</CardTitle>
          <CardDescription>
            {isClassPublished
              ? "Choose one effective date for replacements, endings and additions. To switch several weekdays, end the old schedules and add separate ones. Staffing and holiday edits alone apply immediately."
              : "Plan when this class runs. Shifts are created only when you publish."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isClassPublished && (
            <div className="mb-4 max-w-xs">
              <FormDateInputField
                control={control}
                name="changeFrom"
                clearable
                label="Effective date for schedule changes"
                placeholder="Choose a date"
                // The server accepts dates from the program's today.
                calendarProps={{
                  today: isoDateToJSDate(
                    now
                      .toZonedDateTimeISO(NEURON_TIMEZONE)
                      .toPlainDate()
                      .toString(),
                  ),
                }}
              />
            </div>
          )}
          {schedules.length === 0 ? (
            <Empty variant="dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Calendar />
                </EmptyMedia>
                <EmptyTitle>No schedules yet</EmptyTitle>
                <EmptyDescription>
                  Add a schedule to set when this class runs.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" onClick={() => openSchedule()} size="sm">
                  <Plus />
                  Add a schedule
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <div className="@container/schedules">
                <ItemGroup variant="divided">
                  {schedules.map((field, index) => {
                    const schedule = getValues(`schedules.${index}`);
                    const parsed = ScheduleEditSchema.safeParse(schedule);

                    const saved = schedule.id
                      ? savedSchedules.get(schedule.id)
                      : undefined;
                    const rule = parsed.data?.rule;
                    const displayRule =
                      rule?.type === "single" &&
                      saved?.rule.type === "single" &&
                      saved.window?.dates &&
                      JSON.stringify(rule.extraDates) ===
                        JSON.stringify(saved.rule.extraDates)
                        ? { ...rule, extraDates: saved.window.dates }
                        : rule;
                    const endingSoon = !!saved && ending.includes(saved.id);
                    return (
                      <Item key={field.key} variant="noBorder" size="sm">
                        <ItemContent>
                          <ItemTitle>
                            {displayRule ? (
                              <>
                                {formatScheduleRecurrence(displayRule, {
                                  noDatesLongLabel: "No scheduled meetings",
                                })}{" "}
                                from{" "}
                                {formatTimeRange(
                                  schedule.localStartTime,
                                  schedule.localEndTime,
                                  {
                                    rangeSeparator: " to ",
                                    meridiemSeparator: " ",
                                  },
                                )}{" "}
                                {timeZoneLabel(schedule.tzid)}
                              </>
                            ) : (
                              "Review this schedule’s fields"
                            )}
                          </ItemTitle>
                          {isClassPublished && (
                            <ItemDescription>
                              {endingSoon
                                ? `End from ${changeFrom ? formatDate(Temporal.PlainDate.from(changeFrom)) : "the selected date"} · Other edits to this schedule will be discarded`
                                : (saved?.window?.label ??
                                  "New independent schedule")}
                            </ItemDescription>
                          )}
                          <ItemDescription>
                            {schedule.instructors.length > 0
                              ? "Taught by " +
                                joinWithSeparators(
                                  schedule.instructors.map((i) => i.label),
                                  { sep: ", " },
                                )
                              : "No instructors assigned"}
                          </ItemDescription>
                        </ItemContent>
                        {!saved?.window?.ended && (
                          <ItemActions>
                            {isClassPublished && saved ? (
                              <div className="flex flex-wrap gap-2">
                                {!endingSoon && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openSchedule(index)}
                                  >
                                    {saved.endedFrom
                                      ? "Edit staffing or holidays"
                                      : "Edit or replace"}
                                  </Button>
                                )}
                                {!saved.endedFrom && (
                                  <Button
                                    size="sm"
                                    variant={
                                      endingSoon
                                        ? "outline"
                                        : "destructive-outline"
                                    }
                                    onClick={() =>
                                      setValue(
                                        "endedSchedules",
                                        endingSoon
                                          ? ending.filter(
                                              (id) => id !== saved.id,
                                            )
                                          : [...ending, saved.id],
                                        { shouldDirty: true },
                                      )
                                    }
                                  >
                                    {endingSoon ? "Undo end" : "End schedule"}
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <>
                                <ButtonGroup className="hidden @md/schedules:flex">
                                  <SimpleTooltip content={"Remove schedule"}>
                                    <Button
                                      variant="destructive-outline"
                                      onClick={() => setRemovingIndex(index)}
                                      aria-label="Remove schedule"
                                    >
                                      <Trash2 />
                                    </Button>
                                  </SimpleTooltip>
                                  <SimpleTooltip content={"Edit schedule"}>
                                    <Button
                                      variant="outline"
                                      onClick={() => openSchedule(index)}
                                      aria-label="Edit schedule"
                                    >
                                      <SquarePen />
                                    </Button>
                                  </SimpleTooltip>
                                  <SimpleTooltip content={"Duplicate schedule"}>
                                    <Button
                                      variant="outline"
                                      onClick={() =>
                                        handleDuplicateSchedule(index)
                                      }
                                      aria-label="Duplicate schedule"
                                    >
                                      <Copy />
                                    </Button>
                                  </SimpleTooltip>
                                </ButtonGroup>
                                <DropdownMenu>
                                  <DropdownMenuTrigger
                                    render={
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        className="@md/schedules:hidden"
                                        aria-label="Schedule actions"
                                      />
                                    }
                                  >
                                    <Ellipsis />
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem
                                      onClick={() => openSchedule(index)}
                                    >
                                      <SquarePen />
                                      Edit
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleDuplicateSchedule(index)
                                      }
                                    >
                                      <Copy />
                                      Duplicate
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onClick={() => setRemovingIndex(index)}
                                    >
                                      <Trash2 />
                                      Remove
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </>
                            )}
                          </ItemActions>
                        )}
                      </Item>
                    );
                  })}
                </ItemGroup>
              </div>

              <Button
                type="button"
                onClick={() => openSchedule()}
                variant="outline"
                size="sm"
                className="mt-3"
              >
                <Plus />
                Add a schedule
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      <AlertDialog
        open={removingIndex !== null}
        onOpenChange={(open) => {
          if (!open) setRemovingIndex(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this schedule?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the planned schedule and its assignments when you
              save.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (removingIndex !== null) removeSchedule(removingIndex);
                setRemovingIndex(null);
              }}
            >
              Remove schedule
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
