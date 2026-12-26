"use client";

import { useState, useRef, useEffect } from "react";
import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { useCurrentTime } from "@/hooks/use-current-time";
import { cn } from "@/lib/utils";
import { NotificationFilterMenu } from "./notification-filter-menu";
import { NotificationActionsMenu } from "./notification-actions-menu";
import { NotificationItem } from "./notification-item";
import {
  type Filter,
  getQueryParams,
  emptyMessages,
  groupByDate,
} from "./utils";

function NotificationInboxSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading notifications">
      <div className="px-3 py-2">
        <Skeleton className="h-3 w-14" />
      </div>
      <div className="divide-y">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="space-y-2 px-3 py-3">
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotificationInbox() {
  const { isMobile, setOpenMobile } = useSidebar();
  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [stuckHeader, setStuckHeader] = useState<string | null>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const sentinels = container.querySelectorAll("[data-header-sentinel]");
    if (sentinels.length === 0) return;

    const observer = new IntersectionObserver(
      () => {
        const containerRect = container.getBoundingClientRect();
        let topStuck: string | null = null;

        for (const sentinel of sentinels) {
          const rect = sentinel.getBoundingClientRect();
          const isAboveViewport = rect.top < containerRect.top;
          if (isAboveViewport) {
            topStuck = (sentinel as HTMLElement).dataset.headerSentinel ?? null;
          }
        }

        setStuckHeader(topStuck);
      },
      { root: container, threshold: 0 },
    );

    sentinels.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  });

  const { data: unreadCount = 0 } = clientApi.notification.unreadCount.useQuery(
    undefined,
    {
      refetchInterval: 30_000,
    },
  );

  const { data, isLoading } = clientApi.notification.list.useQuery(
    { limit: 20, ...getQueryParams(filter) },
    { enabled: open },
  );

  const items = data?.items ?? [];
  const groups = groupByDate(items, now.toZonedDateTimeISO(timeZone));
  const isArchivedView = filter === "archived";
  const hasUnread = items.some((n) => !n.read);
  const hasItems = items.length > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SidebarMenuButton
          aria-label={
            unreadCount
              ? `Notifications, ${unreadCount} unread`
              : "Notifications"
          }
          tooltip={{ children: "Notifications", hidden: open }}
        >
          <span className="relative flex shrink-0">
            <Inbox />
            {unreadCount > 0 && (
              <span className="pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive opacity-0 transition-opacity duration-200 group-data-[state=collapsed]:opacity-100" />
            )}
          </span>
          <span className="truncate transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0 group-data-[state=collapsed]:select-none">
            Notifications
          </span>
          {unreadCount > 0 && (
            <span className="ml-auto shrink-0 transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0 group-data-[state=collapsed]:select-none">
              <Badge variant="notification-sm">
                {unreadCount > 99 ? "99+" : unreadCount}
              </Badge>
            </span>
          )}
        </SidebarMenuButton>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // Center the first 32px control row against the trigger, accounting for border and top padding.
        alignOffset={isMobile ? 0 : -5}
        side={isMobile ? "bottom" : "right"}
        padding="none"
        className="w-96 max-w-(--available-width) overflow-hidden"
        // Split the 12px horizontal gutter between the button and the sidebar border on desktop.
        sideOffset={isMobile ? 8 : 6}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-1 pt-1">
          <h3 className="pl-2 text-sm font-semibold">Notifications</h3>
          <div className="flex items-center gap-0.5">
            <NotificationFilterMenu
              filter={filter}
              onFilterChange={setFilter}
            />
            <NotificationActionsMenu
              isArchivedView={isArchivedView}
              hasUnread={hasUnread}
              hasItems={hasItems}
            />
          </div>
        </div>

        {/* Notification list */}
        <ScrollArea
          className="max-h-96"
          viewPortClassName="max-h-96"
          viewPortRef={scrollContainerRef}
        >
          {isLoading ? (
            <NotificationInboxSkeleton />
          ) : items.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm text-muted-foreground">
                {emptyMessages[filter]}
              </p>
            </div>
          ) : (
            <div>
              {groups.map((group) => (
                <div key={group.label}>
                  <div
                    data-header-sentinel={group.label}
                    className="h-0"
                    aria-hidden="true"
                  />
                  <p
                    className={cn(
                      "sticky top-0 z-20 bg-popover px-3 py-1.5 text-xs font-medium text-muted-foreground",
                      "before:absolute before:inset-x-0 before:-top-px before:h-px before:bg-popover",
                      stuckHeader === group.label && "shadow-bottom",
                    )}
                  >
                    {group.label}
                  </p>
                  <div className="divide-y">
                    {group.items.map((n) => (
                      <NotificationItem
                        key={n.id}
                        notification={n}
                        now={now}
                        isArchivedView={isArchivedView}
                        onClose={() => {
                          setOpen(false);
                          setOpenMobile(false);
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
