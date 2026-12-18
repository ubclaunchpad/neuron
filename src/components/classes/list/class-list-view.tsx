"use client";
import { parseAsString, useQueryState } from "nuqs";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

import { clientApi } from "@/trpc/client";

import { FullCalendarProvider } from "@/components/fullcalendar";
import { StaffingProvider } from "@/components/classes/staffing/staffing-provider";
import { useClassShifts } from "@/components/classes/staffing/use-class-shifts";
import { usePermission } from "@/hooks/use-permission";
import { ClassesWorkspace } from "./classes-workspace";

export type ClassesPageContextValue = {
  selectedTermId: string | null;
  selectedClassId: string | null;
  queryTerm: string;
  hasTerms: boolean;
  setSelectedClassId: (id: string | null) => void;
  setSelectedTermId: (id: string) => void;
  /** Open a class; `shiftId` also expands that shift's volunteer editor. */
  openAsideFor: (id: string, shiftId?: string) => void;
  closeAside: () => void;
  expandedShiftId: string | null;
  contentScrollRef: RefObject<HTMLElement | null>;
};

const Ctx = createContext<ClassesPageContextValue | null>(null);

export function useClassesPage() {
  const ctx = useContext(Ctx);
  if (!ctx)
    throw new Error("useClassesPage must be used within the ClassesPage");
  return ctx;
}

export type ClassesView = "list" | "schedule";

type ClassListViewProps = {
  classId: string | null;
  setClassId: (id: string | null) => Promise<URLSearchParams>;
  view: ClassesView;
  setView: (view: ClassesView) => void;
};

export function ClassListView({
  classId,
  setClassId,
  view,
  setView,
}: ClassListViewProps) {
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [expandedShiftId, setExpandedShiftId] = useQueryState(
    "staff",
    parseAsString,
  );
  const canManageVolunteers = usePermission({
    permission: { classes: ["update"] },
  });
  const [queryTerm, setQueryTerm] = useQueryState(
    "term",
    parseAsString.withDefault("current"),
  );

  const openAsideFor = useCallback(
    (id: string, shiftId?: string) => {
      void setClassId(id);
      void setExpandedShiftId(shiftId ?? null);
    },
    [setClassId, setExpandedShiftId],
  );

  const closeAside = useCallback(() => {
    void setClassId(null);
    void setExpandedShiftId(null);
  }, [setClassId, setExpandedShiftId]);

  // When a classId is present (e.g. from URL), fetch the class and navigate
  // to its term so the list shows the correct term's classes.
  const { data: linkedClass } = clientApi.class.byId.useQuery(
    { classId: classId ?? "" },
    { enabled: !!classId },
  );

  useEffect(() => {
    if (
      classId &&
      linkedClass?.termId &&
      linkedClass.termId !== selectedTermId
    ) {
      setSelectedTermId(linkedClass.termId);
      void setQueryTerm(linkedClass.termId);
    }
  }, [classId, linkedClass?.termId, selectedTermId, setQueryTerm]);

  // Load terms first
  const { data: terms, isPending: isLoadingTerms } =
    clientApi.term.all.useQuery();

  const { data: currentTerm, isPending: isLoadingCurrentTerm } =
    clientApi.term.current.useQuery(undefined, {
      enabled: queryTerm === "current" && (terms?.length ?? 0) > 0,
    });

  // Sync selected term once current term or query param changes
  useEffect(() => {
    if (!terms?.length) return;

    if (queryTerm === "current") {
      if (!selectedTermId && currentTerm) {
        setSelectedTermId(currentTerm.id);
      } else if (!selectedTermId && !isLoadingCurrentTerm && terms?.[0]) {
        // No current term returned from backend; fall back to first term
        setSelectedTermId(terms[0].id);
      }
      return;
    }

    if (
      terms.some((term) => term.id === queryTerm) &&
      queryTerm !== selectedTermId
    ) {
      setSelectedTermId(queryTerm);
    }
  }, [currentTerm, queryTerm, selectedTermId, terms]);

  const handleSelectTerm = useCallback(
    (termId: string) => {
      if (termId === selectedTermId) return;

      closeAside();
      setSelectedTermId(termId);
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

  const contextValue = useMemo(
    () => ({
      selectedClassId: classId,
      selectedTermId,
      queryTerm,
      hasTerms,
      setSelectedClassId: setClassId,
      setSelectedTermId: handleSelectTerm,
      openAsideFor,
      closeAside,
      expandedShiftId,
      contentScrollRef,
    }),
    [
      classId,
      selectedTermId,
      queryTerm,
      hasTerms,
      setClassId,
      handleSelectTerm,
      openAsideFor,
      closeAside,
      expandedShiftId,
      contentScrollRef,
    ],
  );

  const shifts = useClassShifts(classListData?.classes);

  return (
    <Ctx.Provider value={contextValue}>
      <StaffingProvider
        enabled={canManageVolunteers && !!classListData}
        termId={classListData?.term.id ?? ""}
        shifts={shifts}
      >
        <FullCalendarProvider>
          <ClassesWorkspace
            view={view}
            setView={setView}
            classes={classListData?.classes}
            shifts={shifts}
            isLoading={isLoadingContent}
            hasTerms={hasTerms}
            termId={selectedTermId}
            onSelectTerm={handleSelectTerm}
          />
        </FullCalendarProvider>
      </StaffingProvider>
    </Ctx.Provider>
  );
}
