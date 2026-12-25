"use client";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import diff from "microdiff";
import { getMutationKey } from "@trpc/react-query";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { clientApi } from "@/trpc/client";
import { diffEntityArray } from "@/utils/formUtils";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { toast } from "sonner";
import { tryCatch } from "@/lib/try-catch";
import { TermForm } from "./content/term-form";
import { TermFormFooter } from "./content/term-form-footer";
import {
  refreshTermQueries,
  TermFormProvider,
  type TermSubmitOptions,
} from "./term-form-provider";
import { toFormValues, type TermEditSchemaOutput } from "./schema";
import { ReviewShifts } from "../../../review-shifts";
import { TermFormSkeleton } from "@/components/classes/list/content/term-form-skeleton";

export const TermFormDialog = NiceModal.create(
  ({
    editingId,
    onCreated,
    onDeleted,
  }: {
    editingId: string | null;
    onCreated?: (termId: string) => void;
    /** Runs before views refresh, so callers can drop state tied to the term. */
    onDeleted?: () => Promise<unknown>;
  }) => {
    const modal = useModal();
    const apiUtils = clientApi.useUtils();
    const queryClient = useQueryClient();
    const editing = !!editingId;

    const {
      data: cachedTerm,
      isFetchedAfterMount,
      isError: isTermError,
    } = clientApi.term.byId.useQuery(
      { termId: editingId ?? "" },
      { enabled: editing, staleTime: 0 },
    );

    // A refetch must not reset unsaved holidays or move the edit onto a newer
    // calendar. Unpublish keeps this dialog open and changes only visibility.
    // NiceModal may reuse this instance before the close animation finishes.
    const [snapshot, setSnapshot] = useState<typeof cachedTerm>();
    const baseline = snapshot?.id === editingId ? snapshot : undefined;
    const termData =
      isFetchedAfterMount && !isTermError && cachedTerm?.id === editingId
        ? cachedTerm
        : baseline;
    if (snapshot && !baseline) setSnapshot(undefined);
    else if (termData && !baseline) setSnapshot(termData);
    const initial = toFormValues(baseline);
    const revision =
      termData && !diff(initial, toFormValues(termData)).length
        ? termData.revision
        : baseline?.revision;

    const { mutateAsync: createTerm } = clientApi.term.create.useMutation();
    const { mutateAsync: previewTerm } = clientApi.term.preview.useMutation();
    const { mutateAsync: updateTerm } = clientApi.term.update.useMutation();

    /** Saves the form, publishing in the same transaction when asked. */
    const saveTerm = async (
      data: TermEditSchemaOutput,
      publish: boolean,
    ): Promise<string | undefined> => {
      if (!editingId) {
        return createTerm({
          name: data.name,
          startDate: data.startDate,
          endDate: data.endDate,
          holidays: data.holidays.map((h) => ({
            startsOn: h.from,
            endsOn: h.to,
          })),
          published: publish || undefined,
        });
      }

      const { holidays, id: _id, ...updateData } = data;
      const { added, edited, deletedIds } = diffEntityArray(
        baseline?.holidays ?? [],
        holidays.map((h) => ({ id: h.id, startsOn: h.from, endsOn: h.to })),
        "id",
      );
      const input = {
        revision,
        id: editingId,
        addedHolidays: added.map(({ startsOn, endsOn }) => ({
          startsOn,
          endsOn,
        })),
        updatedHolidays: edited,
        deletedHolidays: deletedIds,
        ...updateData,
        // Saving a published term never unpublishes it.
        published: publish ? (true as const) : undefined,
      };
      const impact =
        added.length || edited.length || deletedIds.length
          ? await previewTerm(input)
          : undefined;
      if (
        impact?.cancel.length &&
        !(await NiceModal.show(ReviewShifts, { impact, publish }))
      )
        return;
      await updateTerm({ ...input, reviewed: impact });
      return editingId;
    };

    // One flag for the whole save → refresh sequence. The mutation flags
    // alone go false between steps and would re-enable the buttons.
    const [saving, setSaving] = useState(false);

    const onSubmit = async (
      data: TermEditSchemaOutput,
      { publish = false }: TermSubmitOptions = {},
    ) => {
      setSaving(true);
      try {
        // Failures are toasted by the global mutation handler; stop here so
        // the dialog keeps the input. Nothing was written, so a retry is
        // safe.
        const saved = await tryCatch(saveTerm(data, publish));
        if (saved.hasError || !saved.data) return;

        toast.success(
          publish
            ? "Term published."
            : editing
              ? "Term saved."
              : "Draft saved.",
        );
        // Close before refreshing: the refetched term would otherwise flip
        // the open dialog to its published layout for a moment.
        void modal.hide();
        await refreshTermQueries(apiUtils, queryClient);
        // After the refresh, so the caller can select a term that's loaded.
        if (!editingId) onCreated?.(saved.data);
      } finally {
        setSaving(false);
      }
    };

    // Any term mutation in flight, including the footer's unpublish and the
    // danger zone's delete. Closing mid-request would let its completion act
    // on the next dialog opened from this shared modal instance.
    const deleting =
      useIsMutating({ mutationKey: getMutationKey(clientApi.term.delete) }) > 0;
    const unpublishing =
      useIsMutating({ mutationKey: getMutationKey(clientApi.term.unpublish) }) >
      0;
    const busy = saving || deleting || unpublishing;

    const submitting = saving;
    const published = editing && (termData?.published ?? false);

    return (
      <Dialog
        open={modal.visible}
        onOpenChange={(open) => {
          // Escape, the backdrop, and the close button all land here.
          if (open) void modal.show();
          else if (!busy) void modal.hide();
        }}
        // Unmount once closed, so reopening starts from fresh form state and
        // refetches a term that failed to load.
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <DialogContent asChild>
          <TermFormProvider
            key={editing ? editingId : "create"}
            initial={initial}
            onSubmit={(data, options) => void onSubmit(data, options)}
            submitting={submitting}
            published={published}
            editing={editing}
            termId={editingId ?? undefined}
          >
            <DialogHeader>
              <div className="flex items-center gap-2">
                <DialogTitle>{editing ? "Edit term" : "New term"}</DialogTitle>
                {(!editing || termData) && (
                  <Badge
                    variant="compact"
                    color={published ? "success" : "warning"}
                  >
                    {published ? "Published" : "Draft"}
                  </Badge>
                )}
              </div>
              {(!editing || termData) && (
                <DialogDescription>
                  {!termData
                    ? "Group classes under a named date range. New terms start as drafts."
                    : published
                      ? `"${termData.name}" is visible to volunteers and instructors.`
                      : `"${termData.name}" is hidden from volunteers and instructors until you publish it.`}
                </DialogDescription>
              )}
            </DialogHeader>

            {editing && !termData ? (
              <>
                {isTermError ? (
                  <Alert variant="destructive">
                    <AlertDescription>
                      This term couldn&apos;t be loaded. Close the dialog and
                      try again.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <TermFormSkeleton />
                )}
                {/* The real footer would offer draft actions for a term whose
                    status isn't known yet. */}
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" size="sm" />}>
                    Cancel
                  </DialogClose>
                </DialogFooter>
              </>
            ) : (
              <>
                <TermForm termData={termData} onDeleted={onDeleted} />
                <TermFormFooter />
              </>
            )}
          </TermFormProvider>
        </DialogContent>
      </Dialog>
    );
  },
);
