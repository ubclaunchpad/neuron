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
import { clientApi } from "@/trpc/client";
import {
  hasAnyAvailability,
  parseHoursPerWeek,
} from "@/utils/availabilityUtils";
import { CalendarClock, CalendarOff, Copy } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useId } from "react";
import { toast } from "sonner";
import { TermPicker } from "@/components/availability/term-picker";
import { SettingsTabHeader } from "@/components/settings/settings-tab-header";
import { WeeklyHours } from "@/components/availability/weekly-hours";
import { useAvailabilityDrafts } from "./availability-drafts";
import { type Draft, isSameAnswer, toDraft } from "./draft";

function useOpenTerms() {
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
  // Same rule as the classes page: the term in progress, else the nearest one.
  const current = clientApi.term.current.useQuery(undefined, {
    meta: { suppressToast: true },
  });
  // Not ?term: Settings opens over pages that use that themselves.
  const [termId, setTermId] = useQueryState(
    AVAILABILITY_TERM_PARAM,
    parseAsString,
  );

  const openTerms = (terms.data ?? [])
    // Drafts can't be answered, even by roles that can see them.
    .filter(
      ({ published, endDate }) =>
        published && Temporal.PlainDate.compare(endDate, today) >= 0,
    )
    .sort((a, b) => Temporal.PlainDate.compare(a.startDate, b.startDate));
  const unansweredIds = new Set(unanswered.data?.map(({ id }) => id));

  return {
    openTerms,
    unansweredIds,
    selected:
      openTerms.find(({ id }) => id === termId) ??
      openTerms.find(({ id }) => id === current.data?.id) ??
      // Open terms have not ended, so the earliest starting is the nearest.
      openTerms[0],
    setTermId: (id: string) => void setTermId(id),
    // The dots (unanswered) and the default (current) can fail on their own:
    // the picker then shows no dots, or starts on the nearest open term.
    isPending: terms.isPending || current.isPending,
    // Only a list never loaded is an error; a failed refetch keeps the data.
    isError: terms.isError && !terms.data,
    refetch: () => {
      void terms.refetch();
      void unanswered.refetch();
      void current.refetch();
    },
  };
}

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
    : `You're not volunteering in ${termName}. Turn on a day to add hours.`;
}

/** Selects a term when Settings opens on this tab, e.g. from the Home prompt. */
export const AVAILABILITY_TERM_PARAM = "availabilityTerm";

export function AvailabilitySettingsContent() {
  const { selected, setTermId, ...terms } = useOpenTerms();
  const termId = selected?.id ?? "";
  const hoursId = useId();

  const utils = clientApi.useUtils();
  const availability = clientApi.availability.mine.useQuery(
    { termId },
    // Wait for the term list (and current term), so the fallback term is
    // never fetched only to be swapped out.
    { enabled: !terms.isPending && !!selected, meta: { suppressToast: true } },
  );

  // Unsaved edits per term, kept above the tabs so switching terms or tabs
  // never discards them. Unanswered terms ask first; addingIds are the ones
  // where "Add my hours" was chosen.
  const {
    drafts,
    addingIds,
    savingIds,
    setDraft,
    startAdding,
    discard,
    discardSaved,
  } = useAvailabilityDrafts();
  // From the provider, not this mutation: a save started before a tab switch
  // keeps the editor busy when it mounts again.
  const isSaving = savingIds.includes(termId);

  // Options callbacks, unlike mutate()'s, still run if the tab was left.
  const save = clientApi.availability.save.useMutation({
    onSuccess: (_, { termId, ...answer }) => {
      // Show the saved answer before the refetch, or the hours would flash back.
      utils.availability.mine.setData({ termId }, (current) => ({
        previous: current?.previous ?? null,
        answer,
      }));
      discardSaved(termId, toDraft(answer));
      toast.success("Availability saved.");
      void utils.availability.invalidate();
      void utils.coverage.list.invalidate();
      void utils.coverage.byId.invalidate();
    },
  });

  const saved = toDraft(availability.data?.answer);
  const previous = availability.data?.previous;
  const isAdding = addingIds.includes(termId);
  const draft = drafts[termId] ?? saved;
  // After "Add my hours" a never-answered term starts as an empty week, which
  // is itself an answer that can be saved: not volunteering.
  const slots = draft.slots ?? (isAdding ? EMPTY_AVAILABILITY : null);
  const isDirty = termId in drafts || (isAdding && saved.slots === null);
  const isVolunteering = hasAnyAvailability(slots ?? undefined);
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
  const isError = terms.isError || (availability.isError && !availability.data);

  const otherUnsaved = terms.openTerms
    .filter(({ id }) => id !== termId && id in drafts)
    .map(({ name }) => name);
  const unsavedNote = isDirty
    ? "Unsaved changes"
    : otherUnsaved.length > 0
      ? `Unsaved changes in ${joinWithSeparators(otherUnsaved, { sep: ", ", final: " and " })}`
      : "";

  const saveNotVolunteering = () => {
    save.mutate({ termId, slots: EMPTY_AVAILABILITY, hoursPerWeek: null });
  };

  const withHeader = (content: React.ReactNode) => (
    <>
      <SettingsTabHeader
        title="Availability"
        description="Set the times you can volunteer each term."
      >
        {/* Only the term list gates the picker: it stays mounted while a
            term's answer loads or fails, so focus survives a switch and
            another term is always one pick away. */}
        {terms.isPending ? (
          <Skeleton className="h-9 w-45" />
        ) : (
          selected &&
          !terms.isError && (
            <TermPicker
              terms={terms.openTerms}
              unansweredIds={terms.unansweredIds}
              selected={selected}
              onSelect={setTermId}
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
          terms.refetch();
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
            Add the times you can volunteer, or let coordinators know you are
            taking this term off.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              size="sm"
              disabled={isSaving}
              onClick={() => startAdding(termId)}
            >
              Add my hours
            </Button>
            <Button
              variant="outline"
              size="sm"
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
      <Card size="sm" inert={isSaving}>
        <CardHeader>
          <CardTitle>Weekly hours</CardTitle>
          <CardDescription aria-live="polite">
            {describeHours(draft.slots, selected.name, isDirty)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            {/* Offered whenever no day is on, including after "Not this
                term", so changing your mind doesn't mean starting over. */}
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
                    onClick={() => update(toDraft(previous))}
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
                  errors={hoursError ? { message: hoursError } : undefined}
                />
              </FieldContent>
              <div className="w-28 shrink-0">
                <Input
                  id={hoursId}
                  // Text, not number: a number input changes on scroll and
                  // takes "e" and decimals. Anything can be typed, and
                  // anything but a whole number is pointed out rather than
                  // silently changed; 9 digits stay within int32.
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
              slots={slots ?? EMPTY_AVAILABILITY}
              onChange={(next) => update({ slots: next })}
            />
          </div>
        </CardContent>
      </Card>

      {/* Pinned to the bottom of the settings panel, so the unsaved state and
          Save stay in view while scrolling. The negative margins reach the
          panel's p-4 edges. */}
      <div
        data-slot="settings-footer"
        className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-x-2 gap-y-2 border-t bg-background px-4 py-3"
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
              onClick={() => discard(termId)}
            >
              Discard
            </Button>
          )}
          <Button
            size="sm"
            pending={isSaving}
            disabled={!isDirty || !slots || !!hoursError || isSaving}
            onClick={handleSave}
          >
            Save Changes
          </Button>
        </div>
      </div>
    </div>,
  );
}
