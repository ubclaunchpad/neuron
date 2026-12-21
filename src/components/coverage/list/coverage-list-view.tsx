"use client";

import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCurrentTime } from "@/hooks/use-current-time";
import { CoverageItem } from "./components/coverage-item";
import { CoverageItemSkeleton } from "./components/coverage-item-skeleton";
import { useCoveragePage } from "./coverage-page-context";

export function CoverageListView() {
  const now = useCurrentTime();
  const {
    dayGroups,
    handleScroll,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
  } = useCoveragePage();

  return (
    <ScrollArea onScroll={handleScroll} className="h-full w-full">
      <div className="px-(--page-gutter) py-4">
        <DayGroupedList
          groups={dayGroups}
          isLoading={isLoading}
          isFetchingNextPage={isFetchingNextPage}
          hasNextPage={hasNextPage}
          showMonthOnChange
          renderSkeleton={() => <CoverageItemSkeleton />}
          emptyMessage="No coverage requests found."
          renderItem={(item) => (
            <CoverageItem key={item.id} coverageRequest={item} now={now} />
          )}
        />
      </div>
    </ScrollArea>
  );
}
