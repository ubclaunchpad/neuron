"use client";

import type * as React from "react";
import {
  ListEmptyState,
  ListLoadingState,
  ListStateWrapper,
} from "@/components/ui/list-state";
import { SkeletonListGroup } from "@/components/ui/skeleton";
import { TypographyTitle } from "@/components/ui/typography";
import { formatDayHeading, formatMonthDay } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";

export type DayGroup<TItem> = {
  date: Temporal.PlainDate;
  items: readonly TItem[];
};

function DayGroupSection({
  date,
  isToday,
  showMonth,
  density,
  children,
}: {
  date: Temporal.PlainDate;
  isToday: boolean;
  showMonth: boolean;
  density: "default" | "compact";
  children: React.ReactNode;
}) {
  return (
    <section
      data-slot="day-group-section"
      data-date={date.toString()}
      data-density={density}
      className={density === "compact" ? "space-y-1" : "scroll-mt-4 space-y-3"}
    >
      <div
        data-slot="day-group-header"
        className={
          density === "compact" ? "flex items-center gap-2 px-1" : "pt-3 pb-2"
        }
      >
        {density === "compact" ? (
          <>
            <span className="text-xs font-medium text-muted-foreground">
              {formatMonthDay(date)}
            </span>
            {isToday && (
              <span className="text-xs font-semibold text-primary">Today</span>
            )}
          </>
        ) : (
          <TypographyTitle className={cn(isToday && "text-primary")}>
            {formatDayHeading(date, { showMonth })}
            {isToday && " | Today"}
          </TypographyTitle>
        )}
      </div>
      <div
        data-slot="day-group-items"
        className={
          density === "compact"
            ? "flex flex-col gap-0.5"
            : "flex flex-col gap-3"
        }
      >
        {children}
      </div>
    </section>
  );
}

type DayGroupedListProps<TItem> = {
  groups: readonly DayGroup<TItem>[];
  renderItem: (item: TItem, date: Temporal.PlainDate) => React.ReactNode;
  /** The placeholder for one item while loading. */
  skeleton?: React.ReactNode;
  isLoading?: boolean;
  isFetchingNextPage?: boolean;
  hasNextPage?: boolean;
  emptyMessage?: React.ReactNode;
  showMonthOnChange?: boolean;
  density?: "default" | "compact";
  /** Today where the groups' dates are. */
  today: Temporal.PlainDate;
};

function DayGroupedList<TItem>({
  groups,
  renderItem,
  skeleton,
  isLoading = false,
  isFetchingNextPage = false,
  hasNextPage = false,
  emptyMessage = "No results found.",
  showMonthOnChange = false,
  density = "default",
  today,
}: DayGroupedListProps<TItem>) {
  return (
    <div
      data-slot="day-grouped-list"
      data-density={density}
      className={density === "compact" ? "space-y-3" : "space-y-4"}
    >
      {isLoading && <SkeletonListGroup item={skeleton} />}

      {!isLoading && groups.length === 0 && (
        <ListEmptyState className={density === "compact" ? "py-4" : undefined}>
          {emptyMessage}
        </ListEmptyState>
      )}

      {groups.map((group, index) => {
        const previousGroup = groups[index - 1];
        const showMonth =
          showMonthOnChange &&
          (previousGroup?.date.month !== group.date.month ||
            previousGroup.date.year !== group.date.year);
        const groupIsToday = group.date.equals(today);

        return (
          <DayGroupSection
            key={group.date.toString()}
            date={group.date}
            isToday={groupIsToday}
            showMonth={showMonth}
            density={density}
          >
            {group.items.map((item) => renderItem(item, group.date))}
          </DayGroupSection>
        );
      })}

      {isFetchingNextPage && <ListLoadingState />}

      {density === "default" &&
        !isLoading &&
        groups.length > 0 &&
        !hasNextPage && <ListStateWrapper>No more results</ListStateWrapper>}
    </div>
  );
}

export { DayGroupedList };
