"use client";

import { useState } from "react";
import { toast } from "sonner";
import { UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";

type PendingAction = "verify" | "deny";

export function usePendingVerification({
  onRowRemoved,
  onActionFailed,
}: {
  onRowRemoved?: (removedUserId: string, fallbackUserId: string | null) => void;
  onActionFailed?: (userId: string) => void;
} = {}) {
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

  const verificationQuery = clientApi.user.list.useQuery(
    {
      statusesToInclude: [UserStatus.unverified],
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      placeholderData: (prev) => prev,
    },
  );

  const users = verificationQuery.data?.data ?? [];
  const totalCount = verificationQuery.data?.total ?? users.length;

  const invalidateUsers = async (userId: string) => {
    await Promise.all([
      apiUtils.user.byId.invalidate({ userId }),
      apiUtils.user.list.invalidate(),
      apiUtils.user.verificationCount.invalidate(),
    ]);
  };

  const resolveFallbackId = (userId: string): string | null => {
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;
    return users[idx + 1]?.id ?? users[idx - 1]?.id ?? null;
  };

  const verifyMutation = clientApi.user.activate.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      const fallbackId = resolveFallbackId(userId);
      await invalidateUsers(userId);
      onRowRemoved?.(userId, fallbackId);
      toast.success(
        target
          ? `${target.name} ${target.lastName} verified`
          : "Account verified",
      );
    },
    onError: (_error, variables) => onActionFailed?.(variables.userId),
    onSettled: (_data, _error, variables) => clearPending(variables.userId),
  });

  const rejectMutation = clientApi.user.reject.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      const fallbackId = resolveFallbackId(userId);
      await invalidateUsers(userId);
      onRowRemoved?.(userId, fallbackId);
      toast.success(
        target
          ? `${target.name} ${target.lastName}’s request denied`
          : "Request denied",
      );
    },
    onError: (_error, variables) => onActionFailed?.(variables.userId),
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
