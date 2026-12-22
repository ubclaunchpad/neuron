"use client";

import { useState } from "react";
import { toast } from "sonner";
import { UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";

type PendingAction = "verify" | "deny";

export function usePendingVerification() {
  const apiUtils = clientApi.useUtils();
  const [pendingActions, setPendingActions] = useState<
    Record<string, PendingAction>
  >({});

  const clearPending = (userId: string) =>
    setPendingActions((prev) => {
      if (!(userId in prev)) return prev;
      const { [userId]: _, ...rest } = prev;
      return rest;
    });

  const verificationQuery = clientApi.user.list.useInfiniteQuery(
    {
      statusesToInclude: [UserStatus.unverified],
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      placeholderData: (prev) => prev,
    },
  );

  const countQuery = clientApi.user.verificationCount.useQuery(undefined, {
    meta: { suppressToast: true },
  });

  const users =
    verificationQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const totalCount = countQuery.data ?? users.length;

  const invalidateUsers = async (userId: string) => {
    await Promise.all([
      apiUtils.user.byId.invalidate({ userId }),
      apiUtils.user.list.invalidate(),
      apiUtils.user.verificationCount.invalidate(),
    ]);
  };

  const verifyMutation = clientApi.user.activate.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      await invalidateUsers(userId);
      toast.success(
        target
          ? `${target.name} ${target.lastName} verified`
          : "Account verified",
      );
    },
    onSettled: (_data, _error, variables) => clearPending(variables.userId),
  });

  const rejectMutation = clientApi.user.reject.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      await invalidateUsers(userId);
      toast.success(
        target
          ? `${target.name} ${target.lastName}’s request denied`
          : "Request denied",
      );
    },
    onSettled: (_data, _error, variables) => clearPending(variables.userId),
  });

  const verifyUser = (target: ListUser) => {
    setPendingActions((prev) => ({ ...prev, [target.id]: "verify" }));
    verifyMutation.mutate({ userId: target.id });
  };

  const denyUser = (target: ListUser) => {
    setPendingActions((prev) => ({ ...prev, [target.id]: "deny" }));
    rejectMutation.mutate({ userId: target.id });
  };

  return {
    users,
    totalCount,
    isLoading: verificationQuery.isLoading,
    isError: verificationQuery.isError,
    refetch: () => void verificationQuery.refetch(),
    pendingActions,
    verifyUser,
    denyUser,
  };
}
