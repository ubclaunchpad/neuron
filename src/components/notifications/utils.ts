import { Temporal } from "@/lib/temporal";
import type { ListNotification } from "@/models/notification";

export function timeAgo(instant: Temporal.Instant): string {
  const now = Temporal.Now.instant();
  const seconds = Math.floor(instant.until(now).total({ unit: "seconds" }));

  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return instant.toLocaleString(undefined, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
}

export type Filter = "all" | "unread" | "archived";

export function getQueryParams(filter: Filter) {
  switch (filter) {
    case "all":
      return { archived: false } as const;
    case "unread":
      return { read: false, archived: false } as const;
    case "archived":
      return { archived: true } as const;
  }
}

export const emptyMessages: Record<Filter, string> = {
  all: "You're all caught up",
  unread: "No unread notifications",
  archived: "No archived notifications",
};

export function groupByDate(
  items: ListNotification[],
): { label: string; items: ListNotification[] }[] {
  const tz = Temporal.Now.timeZoneId();
  const now = Temporal.Now.zonedDateTimeISO(tz);
  const startOfToday = now.startOfDay().toInstant();
  const sevenDaysAgo = now.startOfDay().subtract({ days: 7 }).toInstant();
  const startOfMonth = now.with({ day: 1 }).startOfDay().toInstant();

  const groups: { label: string; items: ListNotification[] }[] = [];
  const todayItems = items.filter(
    (n) => Temporal.Instant.compare(n.createdAt, startOfToday) >= 0,
  );
  const weekItems = items.filter(
    (n) =>
      Temporal.Instant.compare(n.createdAt, startOfToday) < 0 &&
      Temporal.Instant.compare(n.createdAt, sevenDaysAgo) >= 0,
  );
  const monthItems = items.filter(
    (n) =>
      Temporal.Instant.compare(n.createdAt, sevenDaysAgo) < 0 &&
      Temporal.Instant.compare(n.createdAt, startOfMonth) >= 0,
  );
  const olderItems = items.filter(
    (n) => Temporal.Instant.compare(n.createdAt, startOfMonth) < 0,
  );

  if (todayItems.length > 0) groups.push({ label: "Today", items: todayItems });
  if (weekItems.length > 0)
    groups.push({ label: "This Week", items: weekItems });
  if (monthItems.length > 0)
    groups.push({ label: "This Month", items: monthItems });
  if (olderItems.length > 0) groups.push({ label: "Older", items: olderItems });

  return groups;
}
