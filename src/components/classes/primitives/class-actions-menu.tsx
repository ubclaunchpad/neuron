"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Send, Star, Trash2 } from "lucide-react";
import Link from "next/link";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/use-permission";
import { cn } from "@/lib/utils";
import { useDeleteClass } from "./delete-class-button";
import { usePublishClass } from "./publish-class-button";
import { useClassPreference } from "./star-class-button";

/** Every action available on a class, behind a single "…" trigger. */
export function ClassActionsMenu({
  classId,
  classLabel,
  published,
  className,
  onDeleted,
}: {
  classId: string;
  classLabel: string;
  published: boolean;
  className?: string;
  onDeleted?: () => void | Promise<void>;
}) {
  const canEdit = usePermission({ permission: { classes: ["update"] } });
  const canPublish = usePermission({ permission: { classes: ["create"] } });
  const canPrefer = usePermission({ permission: { classes: ["prefer"] } });
  const canDelete = usePermission({ permission: { classes: ["delete"] } });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { publish } = usePublishClass();
  const { remove, isPending: isDeleting } = useDeleteClass(onDeleted);

  const showPublish = canPublish && !published;
  const hasManage = canEdit || showPublish || canPrefer;
  if (!hasManage && !canDelete) return null;

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className={cn("z-10", className)}
            aria-label={`Actions for ${classLabel}`}
            title="Class actions"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-44">
          {canEdit && (
            <DropdownMenuItem
              render={
                <Link
                  href={{
                    pathname: "/classes/edit",
                    query: { class: classId },
                  }}
                />
              }
            >
              <Pencil />
              Edit class
            </DropdownMenuItem>
          )}
          {showPublish && (
            <DropdownMenuItem onClick={() => publish(classId)}>
              <Send />
              Publish class
            </DropdownMenuItem>
          )}
          {canPrefer && <PreferItem classId={classId} />}
          {hasManage && canDelete && <DropdownMenuSeparator />}
          {canDelete && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 />
              Delete class
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Lives outside the menu so it survives the menu closing. */}
      <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{classLabel}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this class, including its schedules,
              shifts, assignments, and coverage requests. This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep class</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={() => remove(classId)}
            >
              Delete class
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Mounted only while the menu is open, so cards don't each fetch preferences. */
function PreferItem({ classId }: { classId: string }) {
  const { preferred, isLoading, toggle } = useClassPreference(classId);
  return (
    <DropdownMenuItem
      closeOnClick={false}
      disabled={isLoading}
      onClick={() => toggle(!preferred)}
    >
      <Star className={cn(preferred && "fill-primary stroke-primary")} />
      {preferred ? "Remove from preferred" : "Mark as preferred"}
    </DropdownMenuItem>
  );
}
