"use client";

import { ExternalLink } from "lucide-react";
import type { Temporal } from "@/lib/temporal";
import type { ListNotification } from "@/models/notification";
import { Button } from "@/components/ui/button";
import { formatRelativeTime } from "@/lib/date-format";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface NotificationDetailDialogProps {
  notification: ListNotification;
  now: Temporal.Instant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (url: string) => void;
}

export function NotificationDetailDialog({
  notification,
  now,
  open,
  onOpenChange,
  onNavigate,
}: NotificationDetailDialogProps) {
  const timeZone = useDisplayTimeZone();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{notification.title}</DialogTitle>
          <DialogDescription>
            {formatRelativeTime(notification.createdAt, now, { timeZone })}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground whitespace-pre-wrap">
          {notification.body}
        </p>
        {notification.linkUrl && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigate(notification.linkUrl!)}
          >
            <ExternalLink />
            Go to page
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
