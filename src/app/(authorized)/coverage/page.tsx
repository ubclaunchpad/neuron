"use client";

import { CoverageListView } from "@/components/coverage/list/coverage-list-view";
import { DisplayTimeZoneNote } from "@/components/display-time-zone-note";
import { CoverageFilters } from "@/components/coverage/filters/coverage-filters";
import {
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { Suspense } from "react";
import { CoveragePageProvider } from "@/components/coverage/list/coverage-page-context";
import { CoverageAside } from "@/components/coverage/list/coverage-aside";
import { parseAsString, useQueryState } from "nuqs";

export default function CoveragePage() {
  const [coverageId, setCoverageId] = useQueryState(
    "coverageId",
    parseAsString,
  );

  return (
    <PageLayout
      open={!!coverageId}
      onOpenChange={(open) => {
        if (!open) void setCoverageId(null);
      }}
    >
      <CoveragePageProvider
        coverageId={coverageId}
        setCoverageId={setCoverageId}
      >
        <PageLayoutAside>
          <CoverageAside />
        </PageLayoutAside>

        <PageLayoutHeader hideShadow border="always">
          <PageLayoutHeaderContent>
            <PageLayoutHeaderTitle>Coverage Requests</PageLayoutHeaderTitle>
            <DisplayTimeZoneNote />
          </PageLayoutHeaderContent>
          <div className="px-(--page-gutter) pb-4">
            <CoverageFilters />
          </div>
        </PageLayoutHeader>

        <PageLayoutContent fill>
          <CoverageListView />
        </PageLayoutContent>
      </CoveragePageProvider>
    </PageLayout>
  );
}
