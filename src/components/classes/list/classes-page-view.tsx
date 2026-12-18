"use client";

import { PageLayout } from "@/components/page-layout";
import { cn } from "@/lib/utils";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { ClassListView, type ClassesView } from "./class-list-view";

const VIEWS = ["list", "schedule"] as const satisfies readonly ClassesView[];

export function ClassesPageView() {
  const [classId, setClassId] = useQueryState("classId", parseAsString);
  const [, setExpandedShiftId] = useQueryState("staff", parseAsString);
  const [view, setView] = useQueryState(
    "view",
    parseAsStringLiteral(VIEWS).withDefault("list"),
  );

  return (
    <PageLayout
      open={!!classId}
      onOpenChange={(open) => {
        if (open) return;
        void setClassId(null);
        void setExpandedShiftId(null);
      }}
      className={cn(view === "schedule" && "h-svh max-md:mr-0")}
    >
      <ClassListView
        classId={classId}
        setClassId={setClassId}
        view={view}
        setView={(next) => void setView(next)}
      />
    </PageLayout>
  );
}
