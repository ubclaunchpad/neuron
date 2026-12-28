"use client";

import { parseAsString, useQueryState } from "nuqs";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type PropsWithChildren,
} from "react";

import { clientApi } from "@/trpc/client";
import { groupClasses } from "./utils/group-classes";
import { isListed, selectTerm } from "./utils/term-selection";

const ClassesPageContext = createContext<ReturnType<
  typeof useClassesPageValue
> | null>(null);

export function useClassesPage() {
  const ctx = useContext(ClassesPageContext);
  if (!ctx) {
    throw new Error("useClassesPage must be used within ClassesPageProvider");
  }
  return ctx;
}

type ClassesPageProviderProps = PropsWithChildren<{
  classId: string | null;
  setClassId: (id: string | null) => Promise<URLSearchParams>;
}>;

function useClassesPageValue({
  classId,
  setClassId,
}: ClassesPageProviderProps) {
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [requestedTermId, setRequestedTermId] = useQueryState(
    "term",
    parseAsString,
  );

  // When a classId is present (e.g. from URL), fetch the class so the list
  // shows its term's classes.
  const { data: linkedClass } = clientApi.class.byId.useQuery(
    { classId: classId ?? "" },
    { enabled: !!classId, meta: { suppressToast: true } },
  );

  const {
    data: terms,
    isPending: isLoadingTerms,
    isFetching: isFetchingTerms,
    isError: isTermsError,
    refetch: refetchTerms,
  } = clientApi.term.all.useQuery(undefined, {
    meta: { suppressToast: true },
  });
  const hasTerms = (terms?.length ?? 0) > 0;

  const { data: currentTerm, isFetching: isFetchingCurrentTerm } =
    clientApi.term.current.useQuery(undefined, {
      enabled: hasTerms && !isListed(terms, requestedTermId),
    });

  const selection = selectTerm({
    requestedId: requestedTermId,
    classTermId: classId ? linkedClass?.termId : undefined,
    terms,
    isFetchingTerms,
    currentTerm,
    isFetchingCurrentTerm,
  });
  const selectedTermId = selection?.termId ?? null;

  const termParam = selection ? selection.param : requestedTermId;
  useEffect(() => {
    if (termParam !== requestedTermId) void setRequestedTermId(termParam);
  }, [termParam, requestedTermId, setRequestedTermId]);

  const {
    data: classListData,
    isPending: isLoadingClassList,
    isError: isClassListError,
    refetch: refetchClassList,
  } = clientApi.class.list.useQuery(
    { term: selectedTermId ?? "" },
    { meta: { suppressToast: true }, enabled: !!selectedTermId },
  );
  const groups = groupClasses(classListData?.classes ?? []);

  const closeAside = () => void setClassId(null);

  return {
    terms: terms ?? [],
    hasTerms,
    selectedTermId,
    setSelectedTermId: (termId: string) => {
      if (termId === selectedTermId) return;
      closeAside();
      void setRequestedTermId(termId);
    },
    groups,
    // The class list query stays pending until there is a term to load
    isLoadingClasses: isLoadingTerms || (hasTerms && isLoadingClassList),
    // A failed background refresh keeps showing the loaded classes
    isError: (isTermsError && !terms) || (isClassListError && !classListData),
    retry: () => {
      // The classes can fail because their term is gone, so check both
      void refetchTerms();
      if (selectedTermId) void refetchClassList();
    },
    orderedIds: groups
      .flatMap((group) => [
        ...group.classesWithoutSubCategory,
        ...group.subcategories.flatMap((sub) => sub.items),
      ])
      .map((item) => item.id),
    selectedClassId: classId,
    setSelectedClassId: setClassId,
    openAsideFor: (id: string) => void setClassId(id),
    closeAside,
    contentScrollRef,
  };
}

export function ClassesPageProvider(props: ClassesPageProviderProps) {
  const value = useClassesPageValue(props);
  return (
    <ClassesPageContext.Provider value={value}>
      {props.children}
    </ClassesPageContext.Provider>
  );
}
