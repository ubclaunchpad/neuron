"use client";

import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { UserStatus } from "@/models/interfaces";
import type { ListResponse } from "@/models/list-response";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";

type UserPage = ListResponse<ListUser>;

/**
 * Writes a member's new status into every cached list of users, so their row
 * changes in place. The lists are marked stale but not refetched: refetching
 * every page of a long list would move the rows under the person who just
 * clicked. Lists filtered by status, such as the class editor's pickers, catch
 * up the next time they load.
 */
export function useSetListedUserStatus() {
  const queryClient = useQueryClient();

  return async (userId: string, status: UserStatus) => {
    const queryKey = getQueryKey(clientApi.user.list);
    // A fetch that started before the change would bring back the old status.
    await queryClient.cancelQueries({ queryKey });

    const updatePage = (page: UserPage): UserPage => ({
      ...page,
      data: page.data.map((user) =>
        user.id === userId ? { ...user, status } : user,
      ),
    });

    // `user.list` is cached both as single pages and as infinite lists.
    queryClient.setQueriesData<UserPage | InfiniteData<UserPage>>(
      { queryKey },
      (data) => {
        if (!data) return data;
        return "pages" in data
          ? { ...data, pages: data.pages.map(updatePage) }
          : updatePage(data);
      },
    );
    await queryClient.invalidateQueries({ queryKey, refetchType: "none" });
  };
}
