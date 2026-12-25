"use client";

import type { SaveAvailabilityInput } from "@/models/api/availability";
import { clientApi } from "@/trpc/client";
import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { createContext, useContext, useState } from "react";
import { type Draft, isSameAnswer } from "./draft";

type AvailabilityDrafts = {
  /** Unsaved edits per term. */
  drafts: Record<string, Draft>;
  /** Unanswered terms where "Add my hours" was chosen. */
  addingIds: string[];
  /** Terms with a save in flight, from any mount of the editor. */
  savingIds: string[];
  /** Edits that would be lost on close: not ones being saved, and not a
   * bare "Add my hours" with nothing entered yet. */
  hasUnsaved: boolean;
  setDraft: (termId: string, draft: Draft) => void;
  startAdding: (termId: string) => void;
  discard: (termId: string) => void;
  /** After a save: drops the draft unless it was edited since. */
  discardSaved: (termId: string, saved: Draft) => void;
  discardAll: () => void;
};

const AvailabilityDraftsContext = createContext<AvailabilityDrafts | null>(
  null,
);

function without(drafts: Record<string, Draft>, termId: string) {
  return Object.fromEntries(
    Object.entries(drafts).filter(([id]) => id !== termId),
  );
}

/**
 * Holds unsaved availability above the Settings tabs, so switching tabs keeps
 * it and the dialog can ask before closing over it.
 */
export function AvailabilityDraftsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [addingIds, setAddingIds] = useState<string[]>([]);
  const savingIds = useMutationState({
    filters: {
      mutationKey: getMutationKey(clientApi.availability.save),
      status: "pending",
    },
    select: (mutation) =>
      (mutation.state.variables as SaveAvailabilityInput).termId,
  });

  const value: AvailabilityDrafts = {
    drafts,
    addingIds,
    savingIds,
    hasUnsaved: Object.keys(drafts).some((id) => !savingIds.includes(id)),
    setDraft: (termId, draft) =>
      setDrafts((current) => ({ ...current, [termId]: draft })),
    startAdding: (termId) =>
      setAddingIds((ids) => (ids.includes(termId) ? ids : [...ids, termId])),
    discard: (termId) => {
      setDrafts((current) => without(current, termId));
      setAddingIds((ids) => ids.filter((id) => id !== termId));
    },
    discardSaved: (termId, saved) => {
      setDrafts((current) => {
        const draft = current[termId];
        return draft && isSameAnswer(draft, saved)
          ? without(current, termId)
          : current;
      });
      setAddingIds((ids) => ids.filter((id) => id !== termId));
    },
    discardAll: () => {
      setDrafts({});
      setAddingIds([]);
    },
  };

  return (
    <AvailabilityDraftsContext value={value}>
      {children}
    </AvailabilityDraftsContext>
  );
}

export function useAvailabilityDrafts(): AvailabilityDrafts {
  const value = useContext(AvailabilityDraftsContext);
  if (!value) {
    throw new Error(
      "useAvailabilityDrafts must be used inside AvailabilityDraftsProvider",
    );
  }
  return value;
}
