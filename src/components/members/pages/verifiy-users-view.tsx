import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { clientApi } from "@/trpc/client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { ListItem } from "../list";
import { StatusBadge } from "../status-badge";
import {
  ShellHeader,
  ShellSearchInput,
  UsersList,
  UsersViewShell,
} from "./users-view-shell";

export function VerifyUsersView({ className }: { className?: string }) {
  const [showRejected, setShowRejected] = useState(false);

  return (
    <UsersViewShell
      className={className}
      statusesToInclude={[
        UserStatus.unverified,
        ...(showRejected ? [UserStatus.rejected] : []),
      ]}
    >
      <ShellHeader>
        <ShellSearchInput />

        <div className="flex items-center gap-3">
          <Checkbox
            id="show-rejected"
            checked={showRejected}
            onCheckedChange={(checked) => setShowRejected(!!checked)}
          />
          <Label htmlFor="show-rejected">Show Rejected</Label>
        </div>
      </ShellHeader>

      <UsersList>
        {(user) => <VerifyUserListItem key={user.id} user={user} />}
      </UsersList>
    </UsersViewShell>
  );
}

export function VerifyUserListItem({ user }: { user: ListUser }) {
  const apiUtils = clientApi.useUtils();
  const refreshShifts = useRefreshShiftDetails();

  const invalidateAfterDecision = (userId: string) => {
    void refreshShifts();
    return Promise.all([
      apiUtils.user.byId.invalidate({ userId }),
      apiUtils.user.list.invalidate(),
      apiUtils.user.verificationCount.invalidate(),
    ]);
  };

  const { mutate: verifyMutation } = clientApi.user.activate.useMutation({
    onSuccess: ({ userId }) => invalidateAfterDecision(userId),
    onError: (error, { userId }) => {
      if (error.data?.code === "CONFLICT") {
        void invalidateAfterDecision(userId);
      }
    },
  });
  const { mutate: rejectMutation } = clientApi.user.reject.useMutation({
    onSuccess: ({ userId }) => invalidateAfterDecision(userId),
    onError: (error, { userId }) => {
      if (error.data?.code === "CONFLICT") {
        void invalidateAfterDecision(userId);
      }
    },
  });

  return (
    <ListItem
      mainContent={
        <>
          <div className="flex gap-2 items-center">
            <span className="truncate">
              {user.name} {user.lastName}
            </span>
            <StatusBadge status={user.status} className="self-center" />
          </div>
          <span className="block text-sm text-muted-foreground truncate">
            {user.email}
          </span>
        </>
      }
      endContent={
        <div className="flex gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() =>
              verifyMutation({
                userId: user.id,
                requireUnverified: user.status === UserStatus.unverified,
              })
            }
          >
            <Check />
            <span>Verify</span>
          </Button>
          <ConfirmDialog
            title={`Deny ${user.name} ${user.lastName}’s request?`}
            description="Their account request will be rejected and removed from the pending requests list. You can review rejected users later."
            confirmLabel="Deny request"
            cancelLabel="Keep pending"
            confirmVariant="destructive"
          >
            <Button
              variant="destructive-outline"
              size="sm"
              onClick={() => rejectMutation({ userId: user.id })}
            >
              <X />
              <span>Deny</span>
            </Button>
          </ConfirmDialog>
        </div>
      }
    />
  );
}
