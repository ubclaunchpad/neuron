"use client";

import {
  useQueryClient,
  type InfiniteData,
  type Query,
} from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { UserStatus } from "@/models/interfaces";
import type { ListResponse } from "@/models/list-response";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";

type UserPage = ListResponse<ListUser>;

const hasData = (query: Query) => query.state.data !== undefined;

/**
 * Writes a member's new status into every cached list of users, so their row
 * changes in place. Loaded lists are marked stale but not refetched:
 * refetching every page of a long list would move the rows under the person
 * who just clicked. Each list catches up on anything else the change affects
 * the next time it loads.
 */
export function useSetListedUserStatus() {
  const queryClient = useQueryClient();

  return async (userId: string, status: UserStatus) => {
    const queryKey = getQueryKey(clientApi.user.list);
    // A fetch that started before the change would bring back the old status.
    // Only cancel lists that have something to show: cancelling a first load
    // leaves it pending with nothing fetching, stuck on its skeleton.
    await queryClient.cancelQueries({ queryKey, predicate: hasData });

    const updatePage = (page: UserPage): UserPage => ({
      ...page,
      data: page.data.map((user) =>
        user.id === userId ? { ...user, status } : user,
      ),
    });

    // `user.list` is cached both as single pages and as infinite lists.
    queryClient.setQueriesData<UserPage | InfiniteData<UserPage>>(
      { queryKey, predicate: hasData },
      (data) => {
        if (!data) return data;
        return "pages" in data
          ? { ...data, pages: data.pages.map(updatePage) }
          : updatePage(data);
      },
    );

    await queryClient.invalidateQueries({
      queryKey,
      predicate: hasData,
      refetchType: "none",
    });
    // A first load still in flight may return the old status. Restart it
    // instead of waiting for it.
    void queryClient.invalidateQueries({
      queryKey,
      predicate: (query) => !hasData(query),
    });
  };
}
