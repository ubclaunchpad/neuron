import { UserAvatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useImageUrl } from "@/lib/build-image-url";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { Role, UserStatus } from "@/models/interfaces";
import type { ListUser } from "@/models/user";
import { useAuth } from "@/providers/client-auth-provider";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { clientApi } from "@/trpc/client";
import NiceModal from "@ebay/nice-modal-react";
import { Plus, Ban, MoreHorizontalIcon, Power } from "lucide-react";
import { CreateUserDialog } from "../create-user-dialog";
import { InviteUserDialog } from "../invite-user-dialog";
import { ListItem } from "../list";
import { useSetListedUserStatus } from "../use-set-listed-user-status";
import { StatusBadge } from "../status-badge";
import { UserProfileDialog } from "../user-profile-dialog";
import {
  ShellHeader,
  ShellSearchInput,
  UsersList,
  UsersViewShell,
} from "./users-view-shell";

export function ViewUsersView({ className }: { className?: string }) {
  const { user } = useAuth();
  const canInviteUsers = hasPermission({
    user,
    permission: { users: ["invite"] },
  });

  return (
    <UsersViewShell
      className={className}
      statusesToInclude={[UserStatus.active, UserStatus.inactive]}
    >
      <ShellHeader>
        <ShellSearchInput />

        <div className="flex items-center gap-2">
          {canInviteUsers && (
            <Button
              variant="outline"
              onClick={() => NiceModal.show(InviteUserDialog)}
            >
              <Plus />
              <span>Invite User</span>
            </Button>
          )}
          <Button onClick={() => NiceModal.show(CreateUserDialog)}>
            <Plus />
            <span>Add User</span>
          </Button>
        </div>
      </ShellHeader>

      <UsersList>
        {(user) => <ViewUserListItem key={user.id} user={user} />}
      </UsersList>
    </UsersViewShell>
  );
}

// Renders from the list data. A query per row would refetch every member
// whenever the window regains focus.
export function ViewUserListItem({ user }: { user: ListUser }) {
  const { user: ownUser } = useAuth();
  const apiUtils = clientApi.useUtils();
  const avatarSrc = useImageUrl(user.image);
  const refreshShifts = useRefreshShiftDetails();

  const setListedUserStatus = useSetListedUserStatus();

  const { mutate: activateMutation } = clientApi.user.activate.useMutation({
    onSuccess: async ({ userId }) => {
      await Promise.all([
        setListedUserStatus(userId, UserStatus.active),
        apiUtils.user.byId.invalidate({ userId }),
        apiUtils.user.verificationCount.invalidate(),
        refreshShifts(),
      ]);
    },
  });
  const { mutate: deactivateMutation } = clientApi.user.deactivate.useMutation({
    onSuccess: async ({ userId }) => {
      await Promise.all([
        setListedUserStatus(userId, UserStatus.inactive),
        apiUtils.user.byId.invalidate({ userId }),
        refreshShifts(),
      ]);
    },
  });

  return (
    <ListItem
      leadingContent={
        <UserAvatar src={avatarSrc} fallbackText={user.name} size="lg" />
      }
      mainContent={
        <>
          <div className="flex gap-2 items-center">
            <span className="truncate">
              {user.name} {user.lastName}
            </span>
            <Badge variant="outline">{Role.getName(user.role)}</Badge>
          </div>
          <span className="block text-sm text-muted-foreground truncate">
            {user.email}
          </span>
        </>
      }
      endContent={
        <>
          <StatusBadge status={user.status} className="self-center" />

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                aria-label={`Actions for ${user.name} ${user.lastName}`}
                size="icon-sm"
              >
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-60" align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>User Actions</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => {
                    void NiceModal.show(UserProfileDialog, {
                      userId: user.id,
                      initialUser: user,
                    });
                  }}
                >
                  View Profile...
                </DropdownMenuItem>
                <DropdownMenuItem>Reset Password</DropdownMenuItem>
                {ownUser?.id !== user.id && (
                  <>
                    <DropdownMenuSeparator />
                    {user.status === "active" ? (
                      <ConfirmDialog
                        title={`Disable access for ${user.name} ${user.lastName}?`}
                        description={`${user.name} ${user.lastName} will no longer be able to access Neuron and will receive a notification email. You can re-enable access later.`}
                        confirmLabel="Disable access"
                        cancelLabel="Keep access"
                        confirmVariant="destructive"
                      >
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            deactivateMutation({ userId: user.id })
                          }
                        >
                          <Ban />
                          <span>Disable Neuron Access</span>
                        </DropdownMenuItem>
                      </ConfirmDialog>
                    ) : (
                      <DropdownMenuItem
                        onSelect={() => activateMutation({ userId: user.id })}
                      >
                        <Power />
                        <span>Re-enable Neuron Access</span>
                      </DropdownMenuItem>
                    )}
                  </>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
