"use client";

import { useRef } from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { UserCardSkeleton } from "@/components/members/list-skeleton";
import { UserAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SkeletonList } from "@/components/ui/skeleton";
import { WithPermission } from "@/components/utils/with-permission";
import { useImageUrl } from "@/lib/build-image-url";
import type { ListUser } from "@/models/user";
import { usePendingVerification } from "../hooks/use-pending-verification";

function PendingVerificationRow({
  user,
  isVerifying,
  isDenying,
  onVerify,
  onDeny,
  verifyButtonRef,
}: {
  user: ListUser;
  isVerifying: boolean;
  isDenying: boolean;
  onVerify: (user: ListUser) => void;
  onDeny: (user: ListUser) => void;
  verifyButtonRef: (el: HTMLButtonElement | null) => void;
}) {
  const fullName = `${user.name} ${user.lastName}`;
  const avatarSrc = useImageUrl(user.image);
  const busy = isVerifying || isDenying;

  return (
    <li className="@container/applicant">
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
                variant="destructive-outline"
                size="sm"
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
  const cardRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLAnchorElement>(null);
  const verifyButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const restoreFocusTo = (targetUserId: string | null) => {
    // Only restore focus if it is still inside this card or fell to <body>
    // when the row button disabled/unmounted; never steal focus elsewhere.
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      !cardRef.current?.contains(active)
    ) {
      return;
    }
    requestAnimationFrame(() => {
      const current = document.activeElement;
      if (
        current &&
        current !== document.body &&
        !cardRef.current?.contains(current)
      ) {
        return;
      }
      const targetButton = targetUserId
        ? verifyButtonRefs.current.get(targetUserId)
        : undefined;
      (targetButton ?? headingRef.current)?.focus();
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
    onRowRemoved: (_removedId, fallbackUserId) =>
      restoreFocusTo(fallbackUserId),
    onActionFailed: (userId) => restoreFocusTo(userId),
  });

  return (
    <Card ref={cardRef} className="flex max-h-full min-h-0 flex-col">
      <CardHeader className="shrink-0">
        <Link
          ref={headingRef}
          href="/members?active=verification"
          className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle>Pending Verification</CardTitle>
          <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
        </Link>
        {!isError && totalCount > 0 && (
          <CardAction>
            <Badge variant="compact" color="muted">
              {totalCount}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-col">
        <ScrollArea scrollShadow className="min-h-0">
          {isLoading ? (
            <SkeletonList
              numItems={2}
              itemRenderer={() => <UserCardSkeleton />}
            />
          ) : isError ? (
            <ListErrorState onRetry={refetch} />
          ) : users.length === 0 ? (
            <ListEmptyState title="All caught up">
              No accounts are waiting for verification
            </ListEmptyState>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {users.map((person) => (
                  <PendingVerificationRow
                    key={person.id}
                    user={person}
                    isVerifying={pendingActions[person.id] === "verify"}
                    isDenying={pendingActions[person.id] === "deny"}
                    onVerify={verifyUser}
                    onDeny={denyUser}
                    verifyButtonRef={(el) => {
                      if (el) verifyButtonRefs.current.set(person.id, el);
                      else verifyButtonRefs.current.delete(person.id);
                    }}
                  />
                ))}
              </ul>
              {totalCount > users.length && (
                <div className="mt-3 flex justify-end">
                  <Button
                    variant="link-primary"
                    render={<Link href="/members?active=verification" />}
                  >
                    View all {totalCount} requests
                    <ChevronRight aria-hidden />
                  </Button>
                </div>
              )}
            </>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
