import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { UserStatus } from "@/models/interfaces";
import { useAuth } from "@/providers/client-auth-provider";
import NiceModal from "@ebay/nice-modal-react";
import { Plus } from "lucide-react";
import { CreateUserDialog } from "../create-user-dialog";
import { InviteUserDialog } from "../invite-user-dialog";
import { MemberListItem } from "../member-list-item";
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
        {(user) => <MemberListItem key={user.id} user={user} showRole />}
      </UsersList>
    </UsersViewShell>
  );
}
