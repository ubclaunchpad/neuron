"use client";

import { useCoverageFilterParams } from "@/components/coverage/filters/hooks/use-coverage-filter-params";
import { buildFilterInput } from "@/components/coverage/filters/utils";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { clientApi } from "@/trpc/client";
import { useEffect, useMemo, useRef } from "react";
import { CoverageItem } from "./components/coverage-item";
import { CoverageItemSkeleton } from "./components/coverage-item-skeleton";
import { useCoveragePage } from "./coverage-page-context";
import { groupCoverageItemsByDay } from "./utils";

export function CoverageListView() {
  const { setSortedItems } = useCoveragePage();
  const { tab, filters } = useCoverageFilterParams();
  const filterInput = useMemo(
    () => buildFilterInput(tab, filters),
    [tab, filters],
  );

  const infiniteQuery = clientApi.coverage.list.useInfiniteQuery(filterInput, {
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
  });

  const handleScroll = useInfiniteScroll(infiniteQuery);

  const items = useMemo(
    () => infiniteQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [infiniteQuery.data],
  );

  const dayGroups = useMemo(() => groupCoverageItemsByDay(items), [items]);

  const prevItemIds = useRef<string>("");
  useEffect(() => {
    const itemIds = items.map((i) => i.id).join(",");
    if (itemIds !== prevItemIds.current) {
      prevItemIds.current = itemIds;
      setSortedItems(items);
    }
  }, [items, setSortedItems]);

  return (
    <ScrollArea onScroll={handleScroll} className="h-full w-full">
      <div className="px-(--page-gutter) py-4">
        <DayGroupedList
          groups={dayGroups}
          isLoading={infiniteQuery.isLoading}
          isFetchingNextPage={infiniteQuery.isFetchingNextPage}
          hasNextPage={infiniteQuery.hasNextPage}
          showMonthOnChange
          renderSkeleton={() => <CoverageItemSkeleton />}
          emptyMessage="No coverage requests found."
          renderItem={(item) => (
            <CoverageItem key={item.id} coverageRequest={item} />
          )}
        />
      </div>
    </ScrollArea>
  );
}
