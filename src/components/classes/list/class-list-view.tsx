"use client";

import { Plus } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";

import { Loader } from "@/components/utils/loader";
import { usePermission } from "@/hooks/use-permission";
import { clientApi } from "@/trpc/client";

import { ClassDetailsAside } from "@/components/classes/list/class-details-aside";
import { ClassesEmptyView } from "@/components/classes/list/classes-empty-view";
import { ClassCategoriesNav } from "@/components/classes/list/content/class-categories-nav";
import { TermSelect } from "@/components/classes/list/components/term-select";
import {
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { ClassList, groupClasses } from "./content/class-list";
import { ClassListSkeleton } from "./class-list-skeleton";
import Link from "next/link";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";
import { SkeletonAside } from "@/components/ui/skeleton";

export type ClassesPageContextValue = {
  selectedTermId: string | null;
  orderedIds?: string[];
  selectedClassId: string | null;
  queryTerm: string;
  hasTerms: boolean;
  setSelectedClassId: (id: string | null) => Promise<URLSearchParams>;
  setSelectedTermId: (id: string) => void;
  openAsideFor: (id: string) => void;
  closeAside: () => void;
  contentScrollRef: RefObject<HTMLElement | null>;
};

export const ClassesPageContext = createContext<ClassesPageContextValue | null>(
  null,
);

export function ClassesPageContextProvider({
  value,
  children,
}: {
  value: ClassesPageContextValue;
  children: React.ReactNode;
}) {
  return (
    <ClassesPageContext.Provider value={value}>
      {children}
    </ClassesPageContext.Provider>
  );
}

export function useClassesPage() {
  const ctx = useContext(ClassesPageContext);
  if (!ctx)
    throw new Error("useClassesPage must be used within the ClassesPage");
  return ctx;
}

type ClassListViewProps = {
  classId: string | null;
  setClassId: (id: string | null) => Promise<URLSearchParams>;
};

export function ClassListView({ classId, setClassId }: ClassListViewProps) {
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [queryTerm, setQueryTerm] = useQueryState(
    "term",
    parseAsString.withDefault("current"),
  );

  const openAsideFor = useCallback(
    (id: string) => {
      void setClassId(id);
    },
    [setClassId],
  );

  const closeAside = useCallback(() => {
    void setClassId(null);
  }, [setClassId]);

  // When a classId is present (e.g. from URL), fetch the class and navigate
  // to its term so the list shows the correct term's classes.
  const { data: linkedClass } = clientApi.class.byId.useQuery(
    { classId: classId ?? "" },
    { enabled: !!classId },
  );

  const canCreateTerm = usePermission({ permission: { terms: ["create"] } });

  // Load terms first
  const { data: terms, isPending: isLoadingTerms } =
    clientApi.term.all.useQuery();

  const { data: currentTerm, isPending: isLoadingCurrentTerm } =
    clientApi.term.current.useQuery(undefined, {
      enabled: queryTerm === "current" && (terms?.length ?? 0) > 0,
    });

  const selectedTermId =
    queryTerm === "current"
      ? (currentTerm?.id ??
        (!isLoadingCurrentTerm ? terms?.[0]?.id : null) ??
        null)
      : terms?.some((term) => term.id === queryTerm)
        ? queryTerm
        : null;

  useEffect(() => {
    if (
      classId &&
      linkedClass?.termId &&
      linkedClass.termId !== selectedTermId
    ) {
      void setQueryTerm(linkedClass.termId);
    }
  }, [classId, linkedClass?.termId, selectedTermId, setQueryTerm]);

  const handleSelectTerm = useCallback(
    (termId: string) => {
      if (termId === selectedTermId) return;

      closeAside();
      void setQueryTerm(termId);
    },
    [closeAside, selectedTermId, setQueryTerm],
  );

  const hasTerms = (terms?.length ?? 0) > 0;

  // Only fetch classes if we have a selected term
  const { data: classListData, isPending: isLoadingClassList } =
    clientApi.class.list.useQuery(
      { term: selectedTermId ?? queryTerm },
      {
        meta: { suppressToast: true },
        enabled: !!selectedTermId,
      },
    );

  // Determine if we're ready to show content
  const isInitializing =
    isLoadingTerms || (hasTerms && !selectedTermId && isLoadingCurrentTerm);

  const isLoadingContent =
    isInitializing || (!!selectedTermId && isLoadingClassList);

  const groups = useMemo(
    () => groupClasses(classListData?.classes ?? []),
    [classListData],
  );
  const contextValue = useMemo(
    () => ({
      orderedIds: groups
        .flatMap((group) => [
          ...group.classesWithoutSubCategory,
          ...group.subcategories.flatMap((sub) => sub.items),
        ])
        .map((item) => item.id),
      selectedClassId: classId,
      selectedTermId,
      queryTerm,
      hasTerms,
      setSelectedClassId: setClassId,
      setSelectedTermId: handleSelectTerm,
      openAsideFor,
      closeAside,
      contentScrollRef,
    }),
    [
      groups,
      classId,
      selectedTermId,
      queryTerm,
      hasTerms,
      setClassId,
      handleSelectTerm,
      openAsideFor,
      closeAside,
      contentScrollRef,
    ],
  );

  return (
    <ClassesPageContext.Provider value={contextValue}>
      <PageLayoutHeader>
        <PageLayoutHeaderContent>
          <PageLayoutHeaderTitle>Classes</PageLayoutHeaderTitle>

          {/* Only show term select if terms exist */}
          {hasTerms && (
            <TermSelect disableIfSingle={!canCreateTerm} className="order-1" />
          )}
        </PageLayoutHeaderContent>

        <ClassCategoriesNav />
      </PageLayoutHeader>

      <PageLayoutAside>
        <Suspense fallback={<SkeletonAside />}>
          <ClassDetailsAside />
        </Suspense>
      </PageLayoutAside>

      <PageLayoutContent ref={contentScrollRef}>
        <div className="flex flex-col gap-6 px-(--page-gutter) py-9">
          {(isLoadingContent || !!classListData?.classes?.length) && (
            <WithPermission
              permissions={{ permission: { classes: ["create"] } }}
            >
              <Button
                render={
                  <Link
                    href={{
                      pathname: "classes/edit",
                      query: { term: selectedTermId },
                    }}
                  />
                }
              >
                <Plus />
                Create Class
              </Button>
            </WithPermission>
          )}

          <Loader isLoading={isLoadingContent} fallback={<ClassListSkeleton />}>
            {!classListData?.classes?.length ? (
              <ClassesEmptyView />
            ) : (
              <ClassList groups={groups} />
            )}
          </Loader>
        </div>
      </PageLayoutContent>
    </ClassesPageContext.Provider>
  );
}
