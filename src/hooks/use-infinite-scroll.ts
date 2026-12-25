import * as React from "react";

/** The parts of an infinite query that a scrolling list needs. */
export type InfiniteQueryLike<TItem> = {
  data?: { pages?: { data: TItem[] }[] };
  hasNextPage?: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown> | void;
};

export function useInfiniteScroll<TItem>(
  query: InfiniteQueryLike<TItem>,
  options?: { threshold?: number },
) {
  const { threshold = 100 } = options ?? {};

  const handleScroll = React.useCallback<React.UIEventHandler<HTMLDivElement>>(
    (event) => {
      const target = event.currentTarget;

      if (!query.hasNextPage || query.isFetchingNextPage) return;

      const reachedBottom =
        target.scrollTop + target.clientHeight >=
        target.scrollHeight - threshold;

      if (reachedBottom) {
        void query.fetchNextPage();
      }
    },
    [query, threshold],
  );

  return handleScroll;
}
