"use client";

import { SkeletonAside } from "@/components/aside";
import { Plus } from "lucide-react";
import { Suspense } from "react";

import { ListErrorState } from "@/components/ui/list-state";
import { Loader } from "@/components/utils/loader";
import { usePermission } from "@/hooks/use-permission";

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
import { ClassList } from "./content/class-list";
import { ClassListSkeleton } from "./class-list-skeleton";
import { useClassesPage } from "./classes-page-context";
import Link from "next/link";
import { WithPermission } from "@/components/utils/with-permission";
import { Button } from "@/components/ui/button";

export function ClassListView() {
  const {
    selectedTermId,
    hasTerms,
    groups,
    isLoadingClasses,
    isError,
    retry,
    contentScrollRef,
  } = useClassesPage();
  const canCreateTerm = usePermission({ permission: { terms: ["create"] } });
  const hasClasses = groups.length > 0;

  return (
    <>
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
          {(isLoadingClasses || hasClasses) && (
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

          <Loader isLoading={isLoadingClasses} fallback={<ClassListSkeleton />}>
            {isError ? (
              <ListErrorState onRetry={retry} />
            ) : hasClasses ? (
              <ClassList />
            ) : (
              <ClassesEmptyView />
            )}
          </Loader>
        </div>
      </PageLayoutContent>
    </>
  );
}
