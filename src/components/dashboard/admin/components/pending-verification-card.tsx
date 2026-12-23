"use client";

import { useRef } from "react";
import { Check, X } from "lucide-react";
import { DashboardCard } from "@/components/dashboard/dashboard-layout";
import { UserCardSkeleton } from "@/components/members/list-skeleton";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
import { SkeletonList } from "@/components/ui/skeleton";
import { WithPermission } from "@/components/utils/with-permission";
import { useImageUrl } from "@/lib/build-image-url";
import type { ListUser } from "@/models/user";
import {
  usePendingVerification,
  type PendingAction,
} from "../hooks/use-pending-verification";

function isFocusInRowOrLost(row: HTMLElement | null) {
  const active = document.activeElement;
  return !active || active === document.body || !!row?.contains(active);
}

function PendingVerificationRow({
  user,
  isVerifying,
  isDenying,
  onVerify,
  onDeny,
}: {
  user: ListUser;
  isVerifying: boolean;
  isDenying: boolean;
  onVerify: (user: ListUser) => void;
  onDeny: (user: ListUser) => void;
}) {
  const fullName = `${user.name} ${user.lastName}`;
  const avatarSrc = useImageUrl(user.image);
  const busy = isVerifying || isDenying;

  return (
    <li data-user-id={user.id} className="@container/applicant">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 @min-[26rem]/applicant:grid-cols-[auto_minmax(0,1fr)_auto]">
        <UserAvatar
          size="md"
          shape="lg"
          src={avatarSrc}
          fallbackText={fullName}
        />
        <div className="min-w-0">
          <p className="truncate text-sm leading-5 font-medium">{fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <WithPermission permissions={{ permission: { users: ["activate"] } }}>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 @min-[26rem]/applicant:col-span-1">
            <Button
              data-action="verify"
              variant="default"
              size="sm"
              aria-label={`Verify ${fullName}`}
              pending={isVerifying}
              disabled={busy}
              onClick={() => onVerify(user)}
            >
              <Check />
              <span>Verify</span>
            </Button>
            <ConfirmDialog
              title={`Deny ${fullName}’s request?`}
              description="Their account request will be rejected and removed from the pending requests list. You can review rejected users later."
              confirmLabel="Deny request"
              cancelLabel="Keep pending"
              confirmVariant="destructive"
            >
              <Button
                data-action="deny"
                variant="destructive-outline"
                size="sm"
                aria-label={`Deny ${fullName}`}
                pending={isDenying}
                disabled={busy}
                onClick={() => onDeny(user)}
              >
                <X />
                <span>Deny</span>
              </Button>
            </ConfirmDialog>
          </div>
        </WithPermission>
      </div>
    </li>
  );
}

export function PendingVerificationCard() {
  const headingRef = useRef<HTMLAnchorElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const findRow = (userId: string) =>
    Array.from(listRef.current?.children ?? []).find(
      (el): el is HTMLLIElement =>
        el instanceof HTMLLIElement && el.dataset.userId === userId,
    ) ?? null;

  const restoreFocus = (
    originUserId: string,
    targetUserId: string | null,
    action: PendingAction,
  ) => {
    if (!isFocusInRowOrLost(findRow(originUserId))) return;
    requestAnimationFrame(() => {
      if (!isFocusInRowOrLost(findRow(originUserId))) return;
      const targetButton = targetUserId
        ? findRow(targetUserId)?.querySelector<HTMLButtonElement>(
            `button[data-action="${action}"]`,
          )
        : null;
      (targetButton && !targetButton.disabled
        ? targetButton
        : headingRef.current
      )?.focus();
    });
  };

  const {
    users,
    totalCount,
    isLoading,
    isError,
    refetch,
    pendingActions,
    verifyUser,
    denyUser,
  } = usePendingVerification({
    onRowRemoved: (removedId, fallbackUserId) =>
      restoreFocus(removedId, fallbackUserId, "verify"),
    onActionFailed: (userId, action) => restoreFocus(userId, userId, action),
  });

  const hasMore = !isLoading && !isError && totalCount > users.length;

  return (
    <DashboardCard
      title="Pending Verification"
      href="/members?active=verification"
      capped
      headingRef={headingRef}
      badgeCount={!isError ? totalCount : undefined}
      viewAllLabel={hasMore ? `View all ${totalCount} requests` : undefined}
    >
      {isLoading ? (
        <SkeletonList numItems={2} itemRenderer={() => <UserCardSkeleton />} />
      ) : isError ? (
        <ListErrorState onRetry={refetch} />
      ) : users.length === 0 ? (
        <ListEmptyState title="All caught up">
          No accounts are waiting for verification
        </ListEmptyState>
      ) : (
        <ul ref={listRef} className="flex flex-col gap-3">
          {users.map((person) => (
            <PendingVerificationRow
              key={person.id}
              user={person}
              isVerifying={pendingActions[person.id] === "verify"}
              isDenying={pendingActions[person.id] === "deny"}
              onVerify={verifyUser}
              onDeny={denyUser}
            />
          ))}
        </ul>
      )}
    </DashboardCard>
  );
}
