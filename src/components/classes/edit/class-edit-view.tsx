"use client";

import { parseAsString, useQueryState } from "nuqs";

import { ClassEditShell } from "@/components/classes/edit/class-form-shell";
import { clientApi } from "@/trpc/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SingleClass } from "@/models/class";

export function ClassEditView() {
  const router = useRouter();
  const [queryClassId] = useQueryState("class", parseAsString);
  const [queryTermId] = useQueryState("term", parseAsString);
  const isEditing = !!queryClassId;

  const {
    data: cachedClass,
    isFetchedAfterMount,
    isError: isErrorFetchingClass,
  } = clientApi.class.byId.useQuery(
    { classId: queryClassId ?? "" },
    {
      enabled: isEditing,
      // Switching IDs in this mounted editor must fetch even a cached record.
      staleTime: 0,
      retry: false,
      meta: { suppressToast: true },
    },
  );

  const { data: currentTermData, isPending: isLoadingCurrentTerm } =
    clientApi.term.current.useQuery(undefined, {
      enabled: !queryTermId && !isEditing,
    });

  // Freeze the revision and schedule windows together only after a fresh read.
  const [snapshot, setSnapshot] = useState<SingleClass>();
  const editingClassData = snapshot?.id === queryClassId ? snapshot : undefined;
  if (snapshot && !editingClassData) setSnapshot(undefined);
  else if (
    !snapshot &&
    isEditing &&
    isFetchedAfterMount &&
    !isErrorFetchingClass &&
    cachedClass
  )
    setSnapshot(cachedClass);
  const isLoading = isEditing
    ? !editingClassData
    : !queryTermId && isLoadingCurrentTerm;

  // A failed background refresh must leave the mounted editor intact.
  useEffect(() => {
    if (isEditing && isErrorFetchingClass && !editingClassData) {
      router.replace("/classes");
    }
  }, [isEditing, editingClassData, isErrorFetchingClass, router]);

  return (
    <ClassEditShell
      key={editingClassData ? `edit-${editingClassData.id}` : "create"}
      editingClass={editingClassData}
      currentTerm={currentTermData ?? undefined}
      queryTermId={queryTermId}
      isLoading={isLoading}
    />
  );
}
