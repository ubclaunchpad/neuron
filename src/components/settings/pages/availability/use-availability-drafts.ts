"use client";

import type { SaveAvailabilityInput } from "@/models/api/availability";
import { clientApi } from "@/trpc/client";
import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { useState } from "react";
import { type Draft, isSameAnswer } from "./draft";

export type AvailabilityDrafts = ReturnType<typeof useAvailabilityDrafts>;

/** Owned by Settings so drafts and pending saves survive tab switches. */
export function useAvailabilityDrafts() {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // Opening the editor alone enables Save without triggering a discard prompt.
  const [addingIds, setAddingIds] = useState<string[]>([]);
  const savingIds = useMutationState({
    filters: {
      mutationKey: getMutationKey(clientApi.availability.save),
      status: "pending",
    },
    select: (mutation) =>
      (mutation.state.variables as SaveAvailabilityInput).termId,
  });

  const unsavedIds = Object.keys(drafts).filter(
    (id) => !savingIds.includes(id),
  );
  return {
    drafts,
    addingIds,
    savingIds,
    unsavedIds,
    setDraft: (termId: string, draft: Draft) =>
      setDrafts((current) => ({ ...current, [termId]: draft })),
    startAdding: (termId: string) => setAddingIds((ids) => [...ids, termId]),
    discard: (termId: string, saved?: Draft) => {
      setDrafts((current) => {
        // A late success must leave newer edits alone.
        const draft = current[termId];
        if (saved && draft && !isSameAnswer(draft, saved)) return current;
        const next = { ...current };
        delete next[termId];
        return next;
      });
      setAddingIds((ids) => ids.filter((id) => id !== termId));
    },
    discardOnClose: (termIds: string[]) => {
      setDrafts((current) => {
        const next = { ...current };
        for (const id of termIds) delete next[id];
        return next;
      });
      setAddingIds([]);
    },
  };
}
