import { UserAvatar } from "@/components/ui/avatar";

export type UserListItem = {
  id: string;
  fullName: string;
  email?: string | null;
  image?: string | null;
  subtitle?: string | null;
};

export function UserList({
  users,
  emptyLabel = "No users assigned",
}: {
  users: UserListItem[];
  emptyLabel?: string;
}) {
  if (!users.length) {
    return (
      // Matches the height of an avatar row so labels stay centred.
      <span className="flex h-10 items-center font-normal text-muted-foreground">
        {emptyLabel}
      </span>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {users.map((user) => (
        <li key={user.id} className="flex min-w-0 items-center gap-3">
          <UserAvatar
            size="md"
            shape="lg"
            src={user.image}
            fallbackText={user.fullName}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm leading-5 font-medium">
              {user.fullName}
            </div>
            {user.email && (
              <div className="truncate text-xs font-normal text-muted-foreground">
                {user.email}
              </div>
            )}
            {user.subtitle && (
              <div className="truncate text-xs font-normal text-muted-foreground">
                {user.subtitle}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
