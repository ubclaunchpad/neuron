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

  const verificationQuery = clientApi.user.list.useQuery(
    { statusesToInclude: [UserStatus.unverified], perPage: 10 },
    { meta: { suppressToast: true }, placeholderData: (prev) => prev },
  );

  const users = verificationQuery.data?.data ?? [];
  const totalCount = verificationQuery.data?.total ?? users.length;

  const mutationCallbacks = (
    formatToast: (target: ListUser | undefined) => string,
  ) => ({
    onSuccess: async ({ userId }: { userId: string }) => {
      const idx = users.findIndex((u) => u.id === userId);
      const target = idx === -1 ? undefined : users[idx];
      const fallbackId =
        idx === -1 ? null : (users[idx + 1]?.id ?? users[idx - 1]?.id ?? null);
      await Promise.all([
        apiUtils.user.byId.invalidate({ userId }),
        apiUtils.user.list.invalidate(),
        apiUtils.user.verificationCount.invalidate(),
      ]);
      onRowRemoved?.(userId, fallbackId);
      toast.success(formatToast(target));
    },
    onError: (_error: unknown, variables: { userId: string }) =>
      onActionFailed?.(variables.userId),
    onSettled: (
      _data: unknown,
      _error: unknown,
      variables: { userId: string },
    ) =>
      setPendingActions((prev) => {
        if (!(variables.userId in prev)) return prev;
        const { [variables.userId]: _, ...rest } = prev;
        return rest;
      }),
  });

  const verifyMutation = clientApi.user.activate.useMutation(
    mutationCallbacks((u) =>
      u ? `${u.name} ${u.lastName} verified` : "Account verified",
    ),
  );
  const rejectMutation = clientApi.user.reject.useMutation(
    mutationCallbacks((u) =>
      u ? `${u.name} ${u.lastName}’s request denied` : "Request denied",
    ),
  );

  const runAction = (action: PendingAction, target: ListUser) => {
    setPendingActions((prev) => ({ ...prev, [target.id]: action }));
    (action === "verify" ? verifyMutation : rejectMutation).mutate({
      userId: target.id,
    });
  };

  return {
    users,
    totalCount,
    isLoading: verificationQuery.isLoading,
    isError: verificationQuery.isError,
    refetch: () => void verificationQuery.refetch(),
    pendingActions,
    verifyUser: (target: ListUser) => runAction("verify", target),
    denyUser: (target: ListUser) => runAction("deny", target),
  };
}
