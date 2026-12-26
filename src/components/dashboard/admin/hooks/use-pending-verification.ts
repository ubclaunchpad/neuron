"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRefreshUser } from "@/components/members/use-refresh-user";
import { fullName } from "@/lib/full-name";
import { UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";
import { DASHBOARD_POLL_MS } from "./use-admin-dashboard-data";

export type PendingAction = "verify" | "deny";

export function usePendingVerification({
  onRowRemoved,
  onActionFailed,
}: {
  onRowRemoved?: (removedUserId: string, fallbackUserId: string | null) => void;
  onActionFailed?: (userId: string, action: PendingAction) => void;
} = {}) {
  const refreshUser = useRefreshUser();
  const [pendingActions, setPendingActions] = useState<
    Record<string, PendingAction>
  >({});

  const verificationQuery = clientApi.user.list.useQuery(
    { statusesToInclude: [UserStatus.unverified], perPage: 10 },
    {
      meta: { suppressToast: true },
      placeholderData: (prev) => prev,
      refetchInterval: DASHBOARD_POLL_MS,
    },
  );

  const users = verificationQuery.data?.data ?? [];
  const totalCount = verificationQuery.data?.total ?? users.length;

  const findFallbackId = (userId: string) => {
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;
    const isEnabledNeighbor = (u: ListUser) =>
      u.id !== userId && !(u.id in pendingActions);
    return (
      users.slice(idx + 1).find(isEnabledNeighbor)?.id ??
      [...users.slice(0, idx)].reverse().find(isEnabledNeighbor)?.id ??
      null
    );
  };

  const mutationCallbacks = (
    action: PendingAction,
    formatToast: (target: ListUser | undefined) => string,
  ) => ({
    onSuccess: async ({ userId }: { userId: string }) => {
      const target = users.find((u) => u.id === userId);
      const fallbackId = findFallbackId(userId);
      await refreshUser(userId);
      onRowRemoved?.(userId, fallbackId);
      toast.success(formatToast(target));
    },
    onError: async (
      error: { data?: { code?: string } | null },
      variables: { userId: string },
    ) => {
      if (error.data?.code === "CONFLICT") {
        const fallbackId = findFallbackId(variables.userId);
        await refreshUser(variables.userId);
        onRowRemoved?.(variables.userId, fallbackId);
        return;
      }
      onActionFailed?.(variables.userId, action);
    },
    onSettled: (
      _data: unknown,
      _error: unknown,
      variables: { userId: string },
    ) =>
      setPendingActions((prev) => {
        if (!(variables.userId in prev)) return prev;
        const next = { ...prev };
        delete next[variables.userId];
        return next;
      }),
  });

  const verifyMutation = clientApi.user.activate.useMutation(
    mutationCallbacks("verify", (u) =>
      u ? `${fullName(u)} verified` : "Account verified",
    ),
  );
  const rejectMutation = clientApi.user.reject.useMutation(
    mutationCallbacks("deny", (u) =>
      u ? `${fullName(u)}’s request denied` : "Request denied",
    ),
  );

  const runAction = (action: PendingAction, target: ListUser) => {
    setPendingActions((prev) => ({ ...prev, [target.id]: action }));
    if (action === "verify") {
      verifyMutation.mutate({ userId: target.id, requireUnverified: true });
    } else {
      rejectMutation.mutate({ userId: target.id });
    }
  };

  return {
    users,
    totalCount,
    isLoading: verificationQuery.isPending,
    isError: verificationQuery.isError && !verificationQuery.data,
    refetch: () => void verificationQuery.refetch(),
    pendingActions,
    verifyUser: (target: ListUser) => runAction("verify", target),
    denyUser: (target: ListUser) => runAction("deny", target),
  };
}
