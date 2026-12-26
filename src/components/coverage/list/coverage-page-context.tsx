"use client";

import {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from "react";
import { useCoverageFilterParams } from "@/components/coverage/filters/hooks/use-coverage-filter-params";
import {
  buildFilterInput,
  hasActiveCoverageFilters,
} from "@/components/coverage/filters/utils";
import { infiniteScrollHandler } from "@/lib/infinite-scroll";
import { usePermission } from "@/hooks/use-permission";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { groupByDay } from "@/lib/group-by-day";
import type {
  ListCoverageRequestBase,
  ListCoverageRequestWithReason,
} from "@/models/coverage";

export type CoverageListItem =
  | ListCoverageRequestBase
  | ListCoverageRequestWithReason;

const CoveragePageContext = createContext<ReturnType<
  typeof useCoveragePageValue
> | null>(null);

export function useCoveragePage() {
  const ctx = useContext(CoveragePageContext);
  if (!ctx) {
    throw new Error("useCoveragePage must be used within CoveragePageProvider");
  }
  return ctx;
}

type CoveragePageProviderProps = PropsWithChildren<{
  coverageId: string | null;
  setCoverageId: (id: string | null) => Promise<URLSearchParams>;
}>;

function useCoveragePageValue({
  coverageId,
  setCoverageId,
}: CoveragePageProviderProps) {
  const { tab, filters, search } = useCoverageFilterParams();
  const timeZone = useDisplayTimeZone();
  const canViewAll = usePermission({ permission: { shifts: ["view-all"] } });
  const canPreferClasses = usePermission({
    permission: { classes: ["prefer"] },
  });
  const canFillCoverage = usePermission({
    permission: { coverage: ["fill"] },
  });

  // Keep `from`/`to` timestamps stable across renders so the query key only updates when filters change.
  const filterInput = useMemo(
    () =>
      buildFilterInput(tab, filters, {
        timeZone,
        search,
        canViewAll,
        canPreferClasses,
        canFillCoverage,
      }),
    [
      tab,
      filters,
      search,
      timeZone,
      canViewAll,
      canPreferClasses,
      canFillCoverage,
    ],
  );

  const hasActiveFilters = hasActiveCoverageFilters(filters, search, {
    canViewAll,
    canPreferClasses,
    canFillCoverage,
  });

  const infiniteQuery = clientApi.coverage.list.useInfiniteQuery(filterInput, {
    meta: { suppressToast: true },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
  });

  const handleScroll = infiniteScrollHandler(infiniteQuery);

  const items = infiniteQuery.data?.pages.flatMap((page) => page.data) ?? [];

  // Kept apart from the returned object so a selection does not regroup the list.
  const orderedIds = items.map((item) => item.id);
  const dayGroups = groupByDay(items, (item) => item.shift.startAt, timeZone);

  return {
    selectedCoverageId: coverageId,
    openAsideFor: (id: string) => void setCoverageId(id),
    orderedIds,
    dayGroups,
    hasActiveFilters,
    filtersByAvailability: filterInput.matchesAvailability === true,
    handleScroll,
    isLoading: infiniteQuery.isLoading,
    isError: infiniteQuery.isError,
    retry: () => void infiniteQuery.refetch(),
    isFetchingNextPage: infiniteQuery.isFetchingNextPage,
    hasNextPage: infiniteQuery.hasNextPage,
  };
}

export function CoveragePageProvider(props: CoveragePageProviderProps) {
  const value = useCoveragePageValue(props);
  return (
    <CoveragePageContext.Provider value={value}>
      {props.children}
    </CoveragePageContext.Provider>
  );
}
