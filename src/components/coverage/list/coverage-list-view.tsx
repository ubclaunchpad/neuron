"use client";

import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { ListErrorState } from "@/components/ui/list-state";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCurrentTime } from "@/hooks/use-current-time";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { CoverageItem } from "./components/coverage-item";
import { CoverageItemSkeleton } from "./components/coverage-item-skeleton";
import { useCoveragePage } from "./coverage-page-context";

export function CoverageListView() {
  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();
  const {
    dayGroups,
    hasActiveFilters,
    filtersByAvailability,
    handleScroll,
    isLoading,
    isError,
    retry,
    isFetchingNextPage,
    hasNextPage,
  } = useCoveragePage();

  return (
    <ScrollArea onScroll={handleScroll} className="min-h-0 w-full flex-1">
      <div className="px-(--page-gutter) py-4">
        {isError ? (
          <ListErrorState onRetry={retry} />
        ) : (
          <DayGroupedList
            groups={dayGroups}
            today={now.toZonedDateTimeISO(timeZone).toPlainDate()}
            isLoading={isLoading}
            isFetchingNextPage={isFetchingNextPage}
            hasNextPage={hasNextPage}
            showMonthOnChange
            renderSkeleton={() => <CoverageItemSkeleton />}
            emptyMessage={
              // Availability is per term, so shifts in a term without an
              // answer never match it.
              filtersByAvailability
                ? "No coverage requests match your filters. Shifts only match your availability in terms you've added it for."
                : hasActiveFilters
                  ? "No coverage requests match your filters."
                  : "No coverage requests found."
            }
            renderItem={(item) => (
              <CoverageItem key={item.id} coverageRequest={item} now={now} />
            )}
          />
        )}
      </div>
    </ScrollArea>
  );
}
