import type { UIEvent } from "react";

/** How close to the bottom, in pixels, the next page starts loading. */
const THRESHOLD = 100;

/** The parts of an infinite query that a scrolling list needs. */
export type InfiniteQueryLike<TItem> = {
  data?: { pages?: { data: TItem[] }[] };
  hasNextPage?: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown> | void;
};

/** An `onScroll` handler that loads the next page near the bottom. */
export function infiniteScrollHandler<TItem>(query: InfiniteQueryLike<TItem>) {
  return ({ currentTarget }: UIEvent<HTMLDivElement>) => {
    if (!query.hasNextPage || query.isFetchingNextPage) return;

    const remaining =
      currentTarget.scrollHeight -
      currentTarget.scrollTop -
      currentTarget.clientHeight;
    if (remaining <= THRESHOLD) void query.fetchNextPage();
  };
}
