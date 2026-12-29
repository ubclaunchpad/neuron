import { Badge } from "@/components/ui/badge";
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
import { Temporal } from "@/lib/temporal";
import type { SingleSchedule } from "@/models/schedule";
import NiceModal from "@ebay/nice-modal-react";
import {
  Calendar,
  CalendarX2,
  Copy,
  Ellipsis,
  SquarePen,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useWatch, useFieldArray } from "react-hook-form";
import { dayLabel, monthDay } from "../../day-labels";
import {
  CancelRemainingDialog,
  type Cancellation,
} from "../cancel-remaining-dialog";
import {
  describeTimeChange,
  isSameTime,
  isScheduleEdited,
  type EndedSchedule,
} from "../schedule-changes";
import { ScheduleFormDialog } from "../schedule-form/schedule-form-dialog";
import {
  ScheduleEditSchema,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
} from "../schedule-form/schema";
import { useClassForm } from "../class-form-provider";
import { buildEmptySchedule, scheduleOutputToFormValues } from "../utils";
import { isTimeZone, timeZoneLabel } from "@/lib/time-zone";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { tryCatch } from "@/lib/try-catch";
import { clientApi } from "@/trpc/client";

// An older browser may not know a saved zone.
const todayIn = (timeZone: string) =>
  Temporal.Now.plainDateISO(
    isTimeZone(timeZone) ? timeZone : NEURON_TIMEZONE,
  ).toString();

const withTimeOf = (
  { localStartTime, localEndTime, timeAfter }: ScheduleEditSchemaInput,
  schedule: ScheduleEditSchemaInput,
) => ({ ...schedule, localStartTime, localEndTime, timeAfter });

function describeSchedule(schedule: ScheduleEditSchemaInput) {
  const { data } = ScheduleEditSchema.safeParse(schedule);
  return data
    ? `${formatScheduleRecurrence(data.rule, { style: "short" })}, ${formatTimeRange(data.localStartTime, data.localEndTime)} ${timeZoneLabel(data.tzid)}`
    : "Review this schedule’s fields";
}

export function ClassSchedulesSection() {
  const {
    form: { control, getValues, setValue },
    initial,
    editingClass,
    termId,
  } = useClassForm();
  const timeZone = useDisplayTimeZone();
  const isClassPublished = editingClass?.published ?? false;
  const savedSchedules = new Map(editingClass?.schedules.map((s) => [s.id, s]));
  const initialSchedules = new Map(initial.schedules.map((s) => [s.id, s]));
  const endings = useWatch({ control, name: "endedSchedules" });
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
    const current =
      index === undefined
        ? buildEmptySchedule(timeZone)
        : getValues(`schedules.${index}`);
    const values = withLiveTime(current);
    const today = todayIn(values.tzid);
    const result = await tryCatch<ScheduleEditSchemaOutput>(
      NiceModal.show(ScheduleFormDialog, {
        initial: values,
        isEditing: index !== undefined,
        published: isClassPublished,
        upcoming: upcomingMeetings(today, values.id),
        termId,
        termDates: term && { start: term.startDate, end: term.endDate },
      }),
    );
    if (result.hasError) return;
    const edited = scheduleOutputToFormValues(result.data);
    if (index === undefined) addSchedule(edited);
    // Undoing the cancellation should bring back the time it left out.
    else if (
      values !== current &&
      isSameTime(edited, values) &&
      !edited.timeAfter
    )
      replaceSchedule(index, withTimeOf(current, edited));
    else replaceSchedule(index, edited);
  }

  /** What's left of a published schedule, given an unsaved cancellation. */
  function upcomingMeetings(today: string, id?: string) {
    const saved = savedSchedules.get(id ?? "");
    const { next, later, dates } = saved?.upcoming ?? {};
    if (!next || !dates) return undefined;
    const lastDay = endings.find((s) => s.id === id)?.after;
    const kept = (date: string) => !lastDay || date <= lastDay;
    return {
      next,
      later: later && kept(later.date) ? later : undefined,
      dates: dates.filter(kept),
      today,
      until: saved?.until,
    };
  }

  function setEnding(id: string, ending?: EndedSchedule) {
    setValue(
      "endedSchedules",
      [...endings.filter((s) => s.id !== id), ...(ending ? [ending] : [])],
      { shouldDirty: true },
    );
  }

  async function openCancel(saved: SingleSchedule, label: string) {
    const result = await NiceModal.show(CancelRemainingDialog, {
      label,
      dates: saved.upcoming?.dates ?? [],
      today: todayIn(saved.tzid),
      initial: endings.find((s) => s.id === saved.id),
    });
    if (result)
      setEnding(saved.id, { id: saved.id, ...(result as Cancellation) });
  }

  function withSavedTime(current: ScheduleEditSchemaInput) {
    const saved = initialSchedules.get(current.id);
    return saved ? withTimeOf(saved, current) : current;
  }

  /** Leaves out a new time whose shifts are all being cancelled instead. */
  function withLiveTime(current: ScheduleEditSchemaInput) {
    const saved = savedSchedules.get(current.id ?? "");
    const ending = endings.find((s) => s.id === current.id);
    return isClassPublished &&
      saved &&
      !describeTimeChange(saved, current, ending)
      ? withSavedTime(current)
      : current;
  }

  function handleDuplicateSchedule(index: number) {
    const { id: _id, ...copy } = withLiveTime(getValues(`schedules.${index}`));
    copy.timeAfter = undefined;
    if (isClassPublished) {
      const today = todayIn(copy.tzid);
      if (copy.effectiveStart && copy.effectiveStart < today)
        copy.effectiveStart = undefined;
      if (copy.effectiveEnd && copy.effectiveEnd < today)
        copy.effectiveEnd = undefined;
    }
    insertSchedule(index + 1, copy);
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Schedules</CardTitle>
          <CardDescription>
            {isClassPublished
              ? "Times and staffing can change after publishing. Days, dates and time zones can’t."
              : "Plan when this class runs. Shifts are created only when you publish."}
          </CardDescription>
        </CardHeader>

        <CardContent>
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
                    const original = initialSchedules.get(schedule.id);
                    const saved = isClassPublished
                      ? savedSchedules.get(schedule.id ?? "")
                      : undefined;
                    const ending = endings.find((s) => s.id === schedule.id);
                    const edited =
                      !!original && isScheduleEdited(original, schedule);
                    // Published rows show the shifts as they are until saved.
                    const label = describeSchedule(
                      (saved && original) ?? schedule,
                    );
                    return (
                      <ScheduleRow
                        key={field.key}
                        label={label}
                        schedule={schedule}
                        saved={saved}
                        ending={ending}
                        edited={edited}
                        status={
                          !schedule.id && editingClass
                            ? "new"
                            : ending || edited
                              ? "edited"
                              : undefined
                        }
                        onEdit={() => openSchedule(index)}
                        onDuplicate={() => handleDuplicateSchedule(index)}
                        onRemove={
                          saved
                            ? () => openCancel(saved, label)
                            : () => setRemovingIndex(index)
                        }
                        onUndoTime={() =>
                          replaceSchedule(index, withSavedTime(schedule))
                        }
                        onUndoCancel={() => saved && setEnding(saved.id)}
                      />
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

function ScheduleRow({
  label,
  schedule,
  saved,
  ending,
  edited,
  status,
  onEdit,
  onDuplicate,
  onRemove,
  onUndoTime,
  onUndoCancel,
}: {
  label: string;
  schedule: ScheduleEditSchemaInput;
  /** Set for a published schedule, which can only stop, not be removed. */
  saved?: SingleSchedule;
  ending?: EndedSchedule;
  edited: boolean;
  status?: "new" | "edited";
  onEdit: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onUndoTime: () => void;
  onUndoCancel: () => void;
}) {
  const next = saved?.upcoming?.next;
  const timeChange = saved && describeTimeChange(saved, schedule, ending);
  const actions = {
    remove: {
      label: saved ? "Cancel remaining shifts" : "Remove schedule",
      icon: saved ? CalendarX2 : Trash2,
      onClick: onRemove,
      disabled: !!saved && !next,
    },
    edit: {
      label: "Edit schedule",
      icon: SquarePen,
      onClick: onEdit,
      disabled: !!saved && (!next || (!!ending && !ending.after)),
    },
    duplicate: {
      label: "Duplicate schedule",
      icon: Copy,
      onClick: onDuplicate,
      disabled: false,
    },
  };
  return (
    <Item variant="noBorder" size="sm">
      <ItemContent>
        <ItemTitle>
          {label}
          {status && (
            <Badge
              variant="compact"
              color={status === "new" ? "success" : "warning"}
            >
              {status === "new" ? "New" : "Edited"}
            </Badge>
          )}
        </ItemTitle>
        {saved && !timeChange && !ending && (
          <ItemDescription>
            {next ? `Next on ${dayLabel(next.date)}` : "No shifts left"}
            {saved.until && ` · Until ${monthDay(saved.until)}`}
          </ItemDescription>
        )}
        {timeChange && (
          <UnsavedChange undoLabel="Undo time change" onUndo={onUndoTime}>
            {timeChange}
          </UnsavedChange>
        )}
        {ending && (
          <UnsavedChange undoLabel="Undo cancellation" onUndo={onUndoCancel}>
            {ending.after
              ? `Cancels shifts after ${dayLabel(ending.after)}`
              : edited
                ? "Cancels all remaining shifts and discards other edits to this schedule"
                : "Cancels all remaining shifts"}
          </UnsavedChange>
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
      <ItemActions>
        <ButtonGroup className="hidden @md/schedules:flex">
          {[actions.remove, actions.edit, actions.duplicate].map((action) => (
            <SimpleTooltip key={action.label} content={action.label}>
              <Button
                variant={
                  action === actions.remove ? "destructive-outline" : "outline"
                }
                onClick={action.onClick}
                disabled={action.disabled}
                aria-label={action.label}
              >
                <action.icon />
              </Button>
            </SimpleTooltip>
          ))}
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
            {[actions.edit, actions.duplicate].map((action) => (
              <DropdownMenuItem
                key={action.label}
                onClick={action.onClick}
                disabled={action.disabled}
              >
                <action.icon />
                {action.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={actions.remove.onClick}
              disabled={actions.remove.disabled}
            >
              <actions.remove.icon />
              {actions.remove.label}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>
    </Item>
  );
}

function UnsavedChange({
  children,
  undoLabel,
  onUndo,
}: {
  children: React.ReactNode;
  undoLabel: string;
  onUndo: () => void;
}) {
  return (
    <ItemDescription>
      {children} ·{" "}
      <Button
        type="button"
        variant="link-primary"
        aria-label={undoLabel}
        onClick={onUndo}
      >
        Undo
      </Button>
    </ItemDescription>
  );
}
