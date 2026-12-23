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
  rowRef,
  verifyButtonRef,
  denyButtonRef,
}: {
  user: ListUser;
  isVerifying: boolean;
  isDenying: boolean;
  onVerify: (user: ListUser) => void;
  onDeny: (user: ListUser) => void;
  rowRef: (el: HTMLLIElement | null) => void;
  verifyButtonRef: (el: HTMLButtonElement | null) => void;
  denyButtonRef: (el: HTMLButtonElement | null) => void;
}) {
  const fullName = `${user.name} ${user.lastName}`;
  const avatarSrc = useImageUrl(user.image);
  const busy = isVerifying || isDenying;

  return (
    <li ref={rowRef} className="@container/applicant">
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
              ref={verifyButtonRef}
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
                ref={denyButtonRef}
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
  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const actionRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const restoreFocus = (originUserId: string, targetKey: string | null) => {
    const originRow = rowRefs.current.get(originUserId) ?? null;
    if (!isFocusInRowOrLost(originRow)) return;
    requestAnimationFrame(() => {
      if (!isFocusInRowOrLost(rowRefs.current.get(originUserId) ?? null)) {
        return;
      }
      const targetButton = targetKey
        ? actionRefs.current.get(targetKey)
        : undefined;
      const focusTarget =
        targetButton && !targetButton.disabled
          ? targetButton
          : headingRef.current;
      focusTarget?.focus();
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
      restoreFocus(
        removedId,
        fallbackUserId ? `${fallbackUserId}:verify` : null,
      ),
    onActionFailed: (userId, action: PendingAction) =>
      restoreFocus(userId, `${userId}:${action}`),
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
        <ul className="flex flex-col gap-3">
          {users.map((person) => (
            <PendingVerificationRow
              key={person.id}
              user={person}
              isVerifying={pendingActions[person.id] === "verify"}
              isDenying={pendingActions[person.id] === "deny"}
              onVerify={verifyUser}
              onDeny={denyUser}
              rowRef={(el) => {
                if (el) rowRefs.current.set(person.id, el);
                else rowRefs.current.delete(person.id);
              }}
              verifyButtonRef={(el) => {
                const key = `${person.id}:verify`;
                if (el) actionRefs.current.set(key, el);
                else actionRefs.current.delete(key);
              }}
              denyButtonRef={(el) => {
                const key = `${person.id}:deny`;
                if (el) actionRefs.current.set(key, el);
                else actionRefs.current.delete(key);
              }}
            />
          ))}
        </ul>
      )}
    </DashboardCard>
  );
}
