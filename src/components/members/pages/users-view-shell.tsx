import { ScrollArea } from "@/components/ui/scroll-area";
import { infiniteScrollHandler } from "@/lib/infinite-scroll";
import { cn } from "@/lib/utils";
import { type Role, type UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";
import type React from "react";
import { createContext, useContext, useState, type JSX } from "react";
import { Button } from "@/components/ui/button";
import {
  ListEmptyState,
  ListErrorState,
  ListStateWrapper,
} from "@/components/ui/list-state";
import { ListBody } from "../list";
import { SearchInput } from "@/components/ui/search-input";
import { SkeletonList } from "@/components/ui/skeleton";
import { UserCardSkeleton } from "../list-skeleton";

type UsersViewShellContextValue = {
  query: string;
  setQuery: (value: string) => void;
  handleScroll: React.UIEventHandler<any> | undefined;
  users: ListUser[];
  isLoading: boolean;
  isReloading: boolean;
  isEmpty: boolean;
  showNoMoreResults: boolean;
  /** The first page failed, so there's nothing to show. */
  isError: boolean;
  /** A later page failed. The loaded rows stay. */
  isNextPageError: boolean;
  retry: () => void;
  retryNextPage: () => void;
};

const UsersViewShellContext = createContext<UsersViewShellContextValue | null>(
  null,
);

export function useUsersViewShellContext() {
  const ctx = useContext(UsersViewShellContext);
  if (!ctx) {
    throw new Error(
      "ShellSearchInput and UsersList must be used within <UsersViewShell>",
    );
  }
  return ctx;
}

type UsersViewShellProps = {
  statusesToInclude?: UserStatus[];
  rolesToInclude?: Role[];
};

export function UsersViewShell({
  statusesToInclude,
  rolesToInclude,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & UsersViewShellProps) {
  const [query, setQuery] = useState("");

  const infiniteQuery = clientApi.user.list.useInfiniteQuery(
    {
      search: query,
      statusesToInclude,
      rolesToInclude,
    },
    {
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      placeholderData: (prev) => prev,
      select: (data) => ({
        ...data,
        users: data.pages.flatMap((page) => page.data) ?? [],
      }),
    },
  );

  const users = infiniteQuery.data?.users ?? [];

  const hasUsers = users.length > 0;
  // Skeletons only for the first load and the next page. A refetch keeps the
  // rows on screen, so a change to one member doesn't move the list.
  const isLoading = infiniteQuery.isPending || infiniteQuery.isFetchingNextPage;
  const isReloading = infiniteQuery.isPending;
  const isError = infiniteQuery.isError && !hasUsers;
  const isNextPageError = infiniteQuery.isFetchNextPageError;
  const isEmpty = !isLoading && !isError && !hasUsers;
  const showNoMoreResults =
    !isLoading && !isNextPageError && hasUsers && !infiniteQuery.hasNextPage;

  // After a failed page, wait for Try again instead of retrying on every scroll.
  const handleScroll = isNextPageError
    ? undefined
    : infiniteScrollHandler(infiniteQuery);

  return (
    <UsersViewShellContext.Provider
      value={{
        query,
        setQuery,
        users,
        handleScroll,
        isLoading,
        isReloading,
        isEmpty,
        showNoMoreResults,
        isError,
        isNextPageError,
        retry: () => void infiniteQuery.refetch(),
        retryNextPage: () => void infiniteQuery.fetchNextPage(),
      }}
    >
      <div
        className={cn(
          "w-full h-full min-h-0 grid grid-rows-[auto_1fr]",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </UsersViewShellContext.Provider>
  );
}

export function ShellHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-2 mb-3",
        className,
      )}
      {...props}
    />
  );
}

export function ShellSearchInput({
  placeholder = "Search by name or email...",
  "aria-label": ariaLabel = "Search members by name or email",
  className,
  ...props
}: Omit<React.ComponentProps<typeof SearchInput>, "query" | "onQueryChange">) {
  const { query, setQuery } = useUsersViewShellContext();

  return (
    <SearchInput
      query={query}
      onQueryChange={setQuery}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn("min-w-0 flex-1 basis-48 max-w-80", className)}
      {...props}
    />
  );
}

export function UsersList({
  children,
}: {
  children: (value: ListUser, index: number, array: ListUser[]) => JSX.Element;
}) {
  const {
    query,
    users,
    handleScroll,
    isLoading,
    isReloading,
    isEmpty,
    showNoMoreResults,
    isError,
    isNextPageError,
    retry,
    retryNextPage,
  } = useUsersViewShellContext();

  return (
    // Keyed by the search, so new results start at the top.
    <ScrollArea
      key={query}
      onScroll={handleScroll}
      className="-mx-(--page-gutter) min-h-0"
    >
      <div className="px-(--page-gutter) pb-10">
        {isError ? (
          <ListErrorState onRetry={retry} />
        ) : (
          <>
            {!isReloading && <ListBody items={users}>{children}</ListBody>}

            {isLoading && (
              <SkeletonList numItems={3} item={<UserCardSkeleton />} />
            )}

            {isNextPageError && (
              <ListStateWrapper>
                <div className="flex items-center justify-center gap-2">
                  Couldn’t load more members.
                  <Button variant="link-primary" onClick={retryNextPage}>
                    Try again
                  </Button>
                </div>
              </ListStateWrapper>
            )}

            {showNoMoreResults && (
              <ListStateWrapper tone="muted">No more results</ListStateWrapper>
            )}

            {isEmpty && <ListEmptyState query={query} />}
          </>
        )}
      </div>
    </ScrollArea>
  );
}
