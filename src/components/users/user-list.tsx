import { UserAvatar } from "@/components/ui/avatar";

export type UserListItem = {
  id: string;
  fullName: string;
  email?: string | null;
  image?: string | null;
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
        <UserRow key={user.id} user={user} />
      ))}
    </ul>
  );
}

export function UserRow({
  user,
  nameBadge,
  trailing,
}: {
  user: UserListItem;
  nameBadge?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-3">
      <UserAvatar
        size="md"
        shape="lg"
        src={user.image}
        fallbackText={user.fullName}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm leading-5 font-medium">
          <span className="truncate">{user.fullName}</span>
          {nameBadge}
        </div>
        {user.email && (
          <div className="truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </div>
        )}
      </div>
      {trailing}
    </li>
  );
}
