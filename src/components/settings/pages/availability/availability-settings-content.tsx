"use client";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { ListErrorState } from "@/components/ui/list-state";
import { Skeleton } from "@/components/ui/skeleton";
import { EMPTY_AVAILABILITY } from "@/constants";
import { useCurrentTime } from "@/hooks/use-current-time";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { joinWithSeparators } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { timeZoneLabel } from "@/lib/time-zone";
import { nearestOpenTerm } from "@/models/term";
import { clientApi } from "@/trpc/client";
import { getUserFacingErrorMessage } from "@/trpc/error-message";
import {
  hasAnyAvailability,
  parseHoursPerWeek,
} from "@/utils/availabilityUtils";
import { CalendarClock, CalendarOff, Copy } from "lucide-react";
import { useQueryStates } from "nuqs";
import { useEffect, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { TermPicker } from "@/components/availability/term-picker";
import { SettingsTabHeader } from "@/components/settings/settings-tab-header";
import { WeeklyHours } from "@/components/availability/weekly-hours";
import { settingsParsers } from "@/components/settings/settings-params";
import type { AvailabilityDrafts } from "./use-availability-drafts";
import { type Draft, isSameAnswer, toDraft } from "./draft";

/** An empty week is a real answer: not volunteering that term. */
function describeHours(
  slots: string | null,
  termName: string,
  isDirty: boolean,
): string {
  if (slots === null) {
    return `Turn on the days you can volunteer in ${termName}, or save with none to take the term off`;
  }
  if (hasAnyAvailability(slots)) {
    return `Set the times you can volunteer in ${termName}`;
  }
  return isDirty
    ? `No days selected, so you'll be marked as not volunteering in ${termName}`
    : `You're not volunteering in ${termName}. Shifts you're already on stay yours. Turn on a day to add hours.`;
}

export function AvailabilitySettingsContent({
  edits,
}: {
  edits: AvailabilityDrafts;
}) {
  const [{ availabilityTerm }, setSettings] = useQueryStates(settingsParsers);
  const terms = clientApi.term.all.useQuery(undefined, {
    meta: { suppressToast: true },
  });
  const unanswered = clientApi.availability.termsNeedingAnswer.useQuery(
    undefined,
    { meta: { suppressToast: true } },
  );
  const today = useCurrentTime()
    .toZonedDateTimeISO(NEURON_TIMEZONE)
    .toPlainDate();
  const openTerms = (terms.data ?? [])
    // Drafts can't be answered, even by roles that can see them.
    .filter(
      ({ published, endDate }) =>
        published && Temporal.PlainDate.compare(endDate, today) >= 0,
    )
    .sort((a, b) => Temporal.PlainDate.compare(a.startDate, b.startDate));
  const unansweredIds = new Set(unanswered.data?.map(({ id }) => id));

  const selected =
    openTerms.find(({ id }) => id === availabilityTerm) ??
    nearestOpenTerm(openTerms, today.toString());
  const termId = selected?.id ?? "";
  const { drafts, addingIds, savingIds, setDraft, startAdding, discard } =
    edits;
  const isSaving = savingIds.includes(termId);
  const hoursId = useId();
  // Actions that remove the control they were pressed on move focus here, so
  // it doesn't drop to the page behind the dialog.
  const editorRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const addHoursRef = useRef<HTMLButtonElement>(null);
  // "Not this term" swaps the question for the editor only once saved, so
  // focus moves to Save when that render lands.
  const focusSaveOnAnswer = useRef(false);
  useEffect(() => {
    if (!focusSaveOnAnswer.current || !saveRef.current) return;
    focusSaveOnAnswer.current = false;
    saveRef.current.focus();
  });

  const utils = clientApi.useUtils();
  const availability = clientApi.availability.mine.useQuery(
    { termId },
    { enabled: !!selected, meta: { suppressToast: true } },
  );

  // Options callbacks, unlike mutate()'s, still run if the tab was left.
  const save = clientApi.availability.save.useMutation({
    onSuccess: (_, { termId, ...answer }) => {
      // Show the saved answer before the refetch, or the hours would flash back.
      utils.availability.mine.setData({ termId }, (current) => ({
        previous: current?.previous ?? null,
        answer,
      }));
      discard(termId, toDraft(answer));
      toast.success("Availability saved.");
      void utils.availability.invalidate();
      void utils.coverage.list.invalidate();
      void utils.coverage.byId.invalidate();
    },
    meta: { suppressToast: true },
    onError: (error, { termId }) => {
      const name = openTerms.find(({ id }) => id === termId)?.name;
      toast.error(
        name
          ? `Couldn't save your ${name} availability`
          : "Couldn't save your availability",
        {
          description: getUserFacingErrorMessage(error),
          action: {
            label: "Open",
            onClick: () => {
              // Sonner returns focus to the page when the toast closes, which
              // would leave it behind the dialog opening over it.
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
              }
              void setSettings({
                settings: "availability",
                availabilityTerm: termId,
              });
            },
          },
        },
      );
    },
  });

  const saved = toDraft(availability.data?.answer);
  const previous = availability.data?.previous;
  const isAdding = addingIds.includes(termId);
  const draft = drafts[termId] ?? saved;
  const slots = draft.slots ?? (isAdding ? EMPTY_AVAILABILITY : null);
  const isDirty = termId in drafts || (isAdding && saved.slots === null);
  const isVolunteering = hasAnyAvailability(slots);
  const hoursPerWeek = isVolunteering
    ? parseHoursPerWeek(draft.hoursPerWeek)
    : null;
  const hoursError =
    hoursPerWeek === undefined ? "Enter a whole number" : undefined;

  const update = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    if (isSameAnswer(next, saved)) {
      discard(termId);
    } else {
      setDraft(termId, next);
    }
  };

  const handleSave = () => {
    if (!slots || hoursPerWeek === undefined) return;
    save.mutate({ termId, slots, hoursPerWeek });
  };

  const isLoading = terms.isPending || (!!selected && availability.isPending);
  const isError = terms.isLoadingError || availability.isLoadingError;

  const otherUnsaved = openTerms
    .filter(({ id }) => id !== termId && id in drafts)
    .map(({ name }) => name);
  const unsavedNote = isDirty
    ? "Unsaved changes"
    : otherUnsaved.length > 0
      ? `Unsaved changes in ${joinWithSeparators(otherUnsaved, { sep: ", ", final: " and " })}`
      : "";

  const saveNotVolunteering = () => {
    focusSaveOnAnswer.current = true;
    save.mutate(
      { termId, slots: EMPTY_AVAILABILITY, hoursPerWeek: null },
      { onError: () => (focusSaveOnAnswer.current = false) },
    );
  };

  const withHeader = (content: React.ReactNode) => (
    <>
      <SettingsTabHeader
        title="Availability"
        description={`Set the times you can volunteer each term, in ${timeZoneLabel(NEURON_TIMEZONE)}.`}
      >
        {/* Keep the picker mounted while the selected answer loads or fails. */}
        {terms.isPending ? (
          <Skeleton className="h-9 w-45" />
        ) : (
          selected && (
            <TermPicker
              terms={openTerms}
              unansweredIds={unansweredIds}
              selected={selected}
              onSelect={(availabilityTerm) =>
                void setSettings({ availabilityTerm })
              }
              disabled={isSaving}
            />
          )
        )}
      </SettingsTabHeader>
      {content}
    </>
  );

  if (isError) {
    return withHeader(
      <ListErrorState
        onRetry={() => {
          void terms.refetch();
          void unanswered.refetch();
          if (selected) void availability.refetch();
        }}
      />,
    );
  }

  if (isLoading) {
    return withHeader(
      <Skeleton
        role="status"
        aria-label="Loading availability"
        className="h-150 w-full rounded-xl"
      />,
    );
  }

  if (!selected) {
    return withHeader(
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarOff />
          </EmptyMedia>
          <EmptyTitle>No upcoming term yet</EmptyTitle>
          <EmptyDescription>
            You can add your hours once the next term is published.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>,
    );
  }

  // Ask before showing the week, so taking a term off is one click.
  if (slots === null) {
    return withHeader(
      <Empty variant="dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarClock />
          </EmptyMedia>
          <EmptyTitle>Volunteering in {selected.name}?</EmptyTitle>
          <EmptyDescription>
            Add the times you can volunteer, or mark this term as one
            you&apos;re taking off. Shifts you&apos;re already on stay yours, so
            request coverage for any you can&apos;t make.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              ref={addHoursRef}
              size="sm"
              disabled={isSaving}
              onClick={() => {
                flushSync(() => startAdding(termId));
                editorRef.current
                  ?.querySelector<HTMLElement>("[role=switch]")
                  ?.focus();
              }}
            >
              Add my hours
            </Button>
            <Button
              variant="outline"
              size="sm"
              // Keeps focus while saving; on failure it stays here.
              focusableWhenDisabled
              pending={isSaving}
              onClick={saveNotVolunteering}
            >
              Not this term
            </Button>
          </div>
          {/* This screen has no footer, so edits elsewhere are noted here. */}
          {unsavedNote && (
            <p role="status" className="text-sm text-muted-foreground">
              {unsavedNote}
            </p>
          )}
        </EmptyContent>
      </Empty>,
    );
  }

  return withHeader(
    <div className="flex flex-col gap-4">
      {/* Only the inputs are inert while saving: the actions and their status
          stay in the accessibility tree, so focus and aria-busy survive. */}
      <Card size="sm" inert={isSaving} ref={editorRef}>
        <CardHeader>
          <CardTitle>Weekly hours</CardTitle>
          <CardDescription aria-live="polite">
            {describeHours(draft.slots, selected.name, isDirty)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            {!isVolunteering && previous && (
              <Item variant="muted" size="sm">
                <ItemContent>
                  <ItemTitle>
                    Start from your {previous.termName} hours
                  </ItemTitle>
                  <ItemDescription>
                    You can change them before saving.
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      flushSync(() => update(toDraft(previous)));
                      document.getElementById(hoursId)?.focus();
                    }}
                  >
                    <Copy />
                    Use these hours
                  </Button>
                </ItemActions>
              </Item>
            )}
            <Field orientation="horizontal" data-disabled={!isVolunteering}>
              <FieldContent className="flex-1">
                <FieldLabel htmlFor={hoursId}>Hours per week</FieldLabel>
                <FieldDescription id={`${hoursId}-description`}>
                  The most you want each week. Leave empty for no limit.
                </FieldDescription>
                <FieldError
                  id={`${hoursId}-error`}
                  errors={{ message: hoursError }}
                />
              </FieldContent>
              <div className="w-28 shrink-0">
                <Input
                  id={hoursId}
                  // Keep invalid input visible. Nine digits always fit in int32.
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  placeholder="No limit"
                  disabled={!isVolunteering}
                  aria-invalid={!!hoursError}
                  aria-describedby={
                    hoursError
                      ? `${hoursId}-description ${hoursId}-error`
                      : `${hoursId}-description`
                  }
                  value={isVolunteering ? draft.hoursPerWeek : ""}
                  onChange={(event) =>
                    update({ hoursPerWeek: event.target.value })
                  }
                />
              </div>
            </Field>
            <FieldSeparator />
            <WeeklyHours
              slots={slots}
              onChange={(next) => update({ slots: next })}
            />
          </div>
        </CardContent>
      </Card>

      <div
        data-slot="settings-footer"
        className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3"
      >
        <p role="status" className="mr-auto text-sm text-muted-foreground">
          {unsavedNote}
        </p>
        {/* The buttons wrap as a pair, so Save never sits alone on a line. */}
        <div className="flex gap-2">
          {isDirty && (
            <Button
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={() => {
                // An unanswered term goes back to its question instead.
                flushSync(() => discard(termId));
                (saveRef.current ?? addHoursRef.current)?.focus();
              }}
            >
              Discard
            </Button>
          )}
          <Button
            ref={saveRef}
            size="sm"
            // Stays focusable while saving and once saved, so focus stays put.
            focusableWhenDisabled
            pending={isSaving}
            disabled={!isDirty || !!hoursError}
            onClick={handleSave}
          >
            Save Changes
          </Button>
        </div>
      </div>
    </div>,
  );
}
