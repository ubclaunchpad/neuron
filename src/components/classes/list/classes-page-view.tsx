"use client";

import { PageLayout } from "@/components/page-layout";
import { parseAsString, useQueryState } from "nuqs";
import { ClassListView } from "./class-list-view";
import { ClassesPageProvider } from "./classes-page-context";

export function ClassesPageView() {
  const [classId, setClassId] = useQueryState("classId", parseAsString);

  return (
    <PageLayout
      open={!!classId}
      onOpenChange={(open) => {
        if (!open) void setClassId(null);
      }}
    >
      <ClassesPageProvider classId={classId} setClassId={setClassId}>
        <ClassListView />
      </ClassesPageProvider>
    </PageLayout>
  );
}
