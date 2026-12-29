"use client";

import { UserAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/date-format";
import { useImageUrl } from "@/lib/build-image-url";
import { Role } from "@/models/interfaces";
import type { ListUser, User } from "@/models/user";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { ReadonlyField } from "../ui/field";
import { StatusBadge } from "./status-badge";

type UserProfileDialogProps = {
  userId: string;
  initialUser: ListUser;
};

export const UserProfileDialog = NiceModal.create(
  ({ userId, initialUser }: UserProfileDialogProps) => {
    const modal = useModal();
    const timeZone = useDisplayTimeZone();

    const { data: user } = clientApi.user.byId.useQuery(
      { userId },
      {
        staleTime: 0,
        initialData: initialUser as User,
        placeholderData: (prev) => prev,
      },
    );

    const avatarSrc = useImageUrl(user?.image);

    if (!user) return null;

    const joinedDate =
      user.createdAt && formatDate(user.createdAt, { timeZone });

    return (
      <Dialog
        open={modal.visible}
        onOpenChange={(open) => (open ? modal.show() : modal.hide())}
      >
        <DialogContent className="max-w-md flex flex-col">
          <DialogHeader className="items-center text-center">
            <DialogTitle>User Profile</DialogTitle>
            <DialogDescription>
              View this member&apos;s account and membership details.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center gap-3">
            <UserAvatar
              src={avatarSrc}
              fallbackText={`${user.name} ${user.lastName}`}
              size="xl"
            />

            <div className="space-y-1 text-center">
              <p className="text-base font-semibold">
                {user.name} {user.lastName}
              </p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <Separator className="my-6" />

          <div className="space-y-4">
            <ReadonlyField label="Role">
              <Badge variant="outline">{Role.getName(user.role)}</Badge>
            </ReadonlyField>

            <ReadonlyField label="Status">
              <StatusBadge status={user.status} />
            </ReadonlyField>

            <ReadonlyField label="Email address">
              <span className="truncate">{user.email}</span>
            </ReadonlyField>

            <ReadonlyField label="Joined date">
              {joinedDate ?? <Skeleton className="h-4 w-32" />}
            </ReadonlyField>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => modal.hide()}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  },
);
