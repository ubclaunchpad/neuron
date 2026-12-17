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
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";

export type DayGroup<TItem> = {
  date: Temporal.PlainDate;
  items: readonly TItem[];
};

type DayGroupSectionProps = React.ComponentProps<"section"> & {
  date: Temporal.PlainDate;
  isToday?: boolean;
  showMonth?: boolean;
  density?: "default" | "compact";
};

function DayGroupSection({
  date,
  isToday = false,
  showMonth = false,
  density = "default",
  className,
  children,
  ...props
}: DayGroupSectionProps) {
  return (
    <section
      data-slot="day-group-section"
      data-date={date.toString()}
      data-density={density}
      className={cn(
        density === "compact" ? "space-y-1" : "scroll-mt-4 space-y-3",
        className,
      )}
      {...props}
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
            : "flex flex-col gap-3 px-5"
        }
      >
        {children}
      </div>
    </section>
  );
}

type DayGroupedListProps<TItem> = Omit<
  React.ComponentProps<"div">,
  "children"
> & {
  groups: readonly DayGroup<TItem>[];
  renderItem: (item: TItem, date: Temporal.PlainDate) => React.ReactNode;
  renderSkeleton?: () => React.ReactNode;
  isLoading?: boolean;
  isFetchingNextPage?: boolean;
  hasNextPage?: boolean;
  emptyMessage?: React.ReactNode;
  endMessage?: React.ReactNode;
  showMonthOnChange?: boolean;
  showEndMessage?: boolean;
  density?: "default" | "compact";
  today?: Temporal.PlainDate;
  getSectionProps?: (
    date: Temporal.PlainDate,
  ) =>
    | (React.ComponentProps<"section"> & Record<`data-${string}`, string>)
    | undefined;
};

function DayGroupedList<TItem>({
  groups,
  renderItem,
  renderSkeleton,
  isLoading = false,
  isFetchingNextPage = false,
  hasNextPage = false,
  emptyMessage = "No results found.",
  endMessage = "No more results",
  showMonthOnChange = false,
  showEndMessage,
  density = "default",
  today,
  getSectionProps,
  className,
  ...props
}: DayGroupedListProps<TItem>) {
  const currentDay = today ?? Temporal.Now.plainDateISO();
  const shouldShowEndMessage = showEndMessage ?? density === "default";

  return (
    <div
      data-slot="day-grouped-list"
      data-density={density}
      className={cn(
        density === "compact" ? "space-y-3" : "space-y-4",
        className,
      )}
      {...props}
    >
      {isLoading && (
        <SkeletonListGroup
          containerClassName="space-y-3"
          titleContainerClassName="pt-3 pb-2"
          titleClassName="h-6 w-31"
          itemContainerClassName="flex flex-col gap-3 px-5"
          itemRenderer={renderSkeleton ? () => renderSkeleton() : undefined}
        />
      )}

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
        const groupIsToday = group.date.equals(currentDay);

        return (
          <DayGroupSection
            key={group.date.toString()}
            date={group.date}
            isToday={groupIsToday}
            showMonth={showMonth}
            density={density}
            {...getSectionProps?.(group.date)}
          >
            {group.items.map((item) => renderItem(item, group.date))}
          </DayGroupSection>
        );
      })}

      {isFetchingNextPage && <ListLoadingState />}

      {shouldShowEndMessage &&
        !isLoading &&
        groups.length > 0 &&
        !hasNextPage && <ListStateWrapper>{endMessage}</ListStateWrapper>}
    </div>
  );
}

export { DayGroupedList, DayGroupSection };
