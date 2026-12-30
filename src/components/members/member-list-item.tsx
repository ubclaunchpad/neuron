"use client";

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
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { useImageUrl } from "@/lib/build-image-url";
import { fullName } from "@/lib/full-name";
import { Role } from "@/models/interfaces";
import type { ListUser, User } from "@/models/user";
import { useAuth } from "@/providers/client-auth-provider";
import { clientApi } from "@/trpc/client";
import NiceModal from "@ebay/nice-modal-react";
import { Ban, MoreHorizontalIcon, Power } from "lucide-react";
import { ListItem } from "./list";
import { StatusBadge } from "./status-badge";
import { UserProfileDialog } from "./user-profile-dialog";

/** A member row with its profile and access actions. */
export function MemberListItem({
  user: initialUser,
  showRole = false,
}: {
  user: ListUser;
  showRole?: boolean;
}) {
  const { user: ownUser } = useAuth();
  const { data: user } = clientApi.user.byId.useQuery(
    { userId: initialUser.id },
    {
      initialData: initialUser as User,
      // React Query timestamps initial data when the query is created.
      placeholderData: (prev) => prev,
    },
  );

  const avatarSrc = useImageUrl(user.image);

  const apiUtils = clientApi.useUtils();
  const refreshShifts = useRefreshShiftDetails();
  // Member lists hold active and disabled accounts, so neither change moves a
  // row. Refreshing the lists would swap every row for a skeleton.
  const onSuccess = ({ userId }: { userId: string }) =>
    Promise.all([apiUtils.user.byId.invalidate({ userId }), refreshShifts()]);
  const { mutate: activateMutation } = clientApi.user.activate.useMutation({
    onSuccess,
  });
  const { mutate: deactivateMutation } = clientApi.user.deactivate.useMutation({
    onSuccess,
  });

  return (
    <ListItem
      leadingContent={
        <UserAvatar src={avatarSrc} fallbackText={user.name} size="lg" />
      }
      mainContent={
        <>
          <div className="flex gap-2 items-center">
            <span className="truncate">{fullName(user)}</span>
            {showRole && (
              <Badge variant="outline">{Role.getName(user.role)}</Badge>
            )}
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
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  aria-label={`Actions for ${fullName(user)}`}
                  size="icon-sm"
                />
              }
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-60" align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>User Actions</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => {
                    void NiceModal.show(UserProfileDialog, {
                      userId: user.id,
                      initialUser: initialUser,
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
                        title={`Disable access for ${fullName(user)}?`}
                        description={`${fullName(user)} will no longer be able to access Neuron and will receive a notification email. You can re-enable access later.`}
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
