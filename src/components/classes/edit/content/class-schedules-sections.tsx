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
import NiceModal from "@ebay/nice-modal-react";
import {
  Calendar,
  Copy,
  Ellipsis,
  SquarePen,
  Plus,
  Trash2,
} from "lucide-react";
import { useCallback, useState } from "react";
import { useFieldArray } from "react-hook-form";
import { ScheduleFormDialog } from "../schedule-form/schedule-form-dialog";
import type {
  ScheduleEditSchemaInput,
  ScheduleEditSchemaOutput,
} from "../schedule-form/schema";
import { useClassForm } from "../class-form-provider";
import { buildEmptySchedule, scheduleOutputToFormValues } from "../utils";
import { tryCatch } from "@/lib/try-catch";
import { clientApi } from "@/trpc/client";

export function ClassSchedulesSection() {
  const {
    form: { control, getValues },
    termId,
    isClassPublished,
  } = useClassForm();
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

  const handleAddSchedule = useCallback(async () => {
    const { data: newScheduleData, hasError } =
      await tryCatch<ScheduleEditSchemaOutput>(
        NiceModal.show(ScheduleFormDialog, {
          initial: buildEmptySchedule(),
          isEditing: false,
          termDates: term && { start: term.startDate, end: term.endDate },
        }),
      );
    if (hasError) return;
    addSchedule(scheduleOutputToFormValues(newScheduleData));
  }, [addSchedule, term]);

  const handleEditSchedule = useCallback(
    async (index: number, schedule: ScheduleEditSchemaOutput) => {
      const { data: updatedScheduleData, hasError } =
        await tryCatch<ScheduleEditSchemaOutput>(
          NiceModal.show(ScheduleFormDialog, {
            initial: scheduleOutputToFormValues(schedule),
            isEditing: true,
            published: isClassPublished,
            termDates: term && { start: term.startDate, end: term.endDate },
          }),
        );
      if (hasError) return;
      replaceSchedule(index, scheduleOutputToFormValues(updatedScheduleData));
    },
    [replaceSchedule, term, isClassPublished],
  );

  const handleDuplicateSchedule = useCallback(
    (index: number) => {
      const schedule = getValues(`schedules.${index}`);

      // Drop the id so this is treated as a new schedule
      const { id, ...rest } = schedule;
      insertSchedule(index, rest);
    },
    [insertSchedule, getValues],
  );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Schedules</CardTitle>
          <CardDescription>
            When this class runs. Shifts are created from each schedule.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {schedules.length === 0 ? (
            <Empty className="border border-dashed">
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
                <Button
                  type="button"
                  onClick={() => handleAddSchedule()}
                  size="sm"
                >
                  <Plus />
                  Add a schedule
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <div className="@container/schedules">
                <ItemGroup className="gap-0 overflow-hidden rounded-md border divide-y has-data-[size=sm]:gap-0">
                  {schedules.map((field, index) => {
                    const schedule = getValues(
                      `schedules.${index}`,
                    ) as ScheduleEditSchemaOutput;

                    return (
                      <Item
                        key={field.key}
                        variant="noBorder"
                        size="sm"
                        className="rounded-none"
                      >
                        <ItemContent className="gap-1">
                          <ItemTitle>
                            {formatScheduleRecurrence(schedule.rule)} from{" "}
                            {formatTimeRange(
                              schedule.localStartTime,
                              schedule.localEndTime,
                              {
                                rangeSeparator: " to ",
                                meridiemSeparator: " ",
                              },
                            )}
                          </ItemTitle>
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
                        <ItemActions>
                          {/* Wide rows show the buttons; once the list is narrow
                          they collapse into one menu so the text keeps room. */}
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
                                onClick={() =>
                                  handleEditSchedule(index, schedule)
                                }
                                aria-label="Edit schedule"
                              >
                                <SquarePen />
                              </Button>
                            </SimpleTooltip>
                            <SimpleTooltip content={"Duplicate schedule"}>
                              <Button
                                variant="outline"
                                onClick={() => handleDuplicateSchedule(index)}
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
                                onClick={() =>
                                  handleEditSchedule(index, schedule)
                                }
                              >
                                <SquarePen />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDuplicateSchedule(index)}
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
                        </ItemActions>
                      </Item>
                    );
                  })}
                </ItemGroup>
              </div>

              <Button
                type="button"
                onClick={() => handleAddSchedule()}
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
              It will be removed when you save the class, along with its shifts
              and assignments.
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
