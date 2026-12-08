"use client";

import { ExternalLink } from "lucide-react";
import type { ListNotification } from "@/models/notification";
import { Button } from "@/components/primitives/button";
import { formatRelativeTime } from "@/lib/date-format";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface NotificationDetailDialogProps {
  notification: ListNotification;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (url: string) => void;
}

export function NotificationDetailDialog({
  notification,
  open,
  onOpenChange,
  onNavigate,
}: NotificationDetailDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{notification.title}</DialogTitle>
          <DialogDescription className="text-xs">
            {formatRelativeTime(notification.createdAt)}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground whitespace-pre-wrap">
          {notification.body}
        </p>
        {notification.linkUrl && (
          <Button
            variant="outline"
            size="sm"
            startIcon={<ExternalLink />}
            onClick={() => onNavigate(notification.linkUrl!)}
          >
            Go to page
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
