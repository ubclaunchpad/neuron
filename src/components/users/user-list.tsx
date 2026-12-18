import { Avatar } from "@/components/primitives/avatar";
import type { ReactNode } from "react";

export type UserListItem = {
  id: string;
  fullName: string;
  email?: string | null;
  image?: string | null;
  subtitle?: string | null;
  nameSuffix?: ReactNode;
};

export function UserList({
  users,
  emptyLabel = "No users assigned",
}: {
  users: UserListItem[];
  emptyLabel?: string;
}) {
  if (!users.length) {
    return <span className="text-muted-foreground">{emptyLabel}</span>;
  }

  return (
    <div className="flex flex-col gap-3">
      {users.map((user) => (
        <div key={user.id} className="inline-flex items-center gap-2.5">
          <Avatar
            className="rounded-lg size-10"
            src={user.image}
            fallbackText={user.fullName}
          />
          <div className="min-w-0">
            <div className="mb-0.5 flex items-center gap-1.5 text-sm font-medium leading-none">
              <span className="min-w-0 truncate">{user.fullName}</span>
              {user.nameSuffix}
            </div>
            {user.email && (
              <div className="truncate text-xs text-muted-foreground">
                {user.email}
              </div>
            )}
            {user.subtitle && (
              <div className="truncate text-xs text-muted-foreground">
                {user.subtitle}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
