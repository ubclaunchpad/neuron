import { Temporal } from "@/lib/temporal";
import type { ListNotification } from "@/models/notification";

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

type NotificationGroup = { label: string; items: ListNotification[] };

/**
 * Groups notifications by when they arrived, relative to local days in `now`'s
 * time zone. Each notification lands in the first group whose start it is on or
 * after, so groups never overlap. Early in a month, "This Week" reaches back
 * past the first of the month and "This Month" is empty.
 */
export function groupByDate(
  items: ListNotification[],
  now: Temporal.ZonedDateTime = Temporal.Now.zonedDateTimeISO(),
): NotificationGroup[] {
  const startOfToday = now.startOfDay();
  const bounded = [
    { label: "Today", start: startOfToday },
    // Take the start of that day rather than subtracting from startOfToday, so a
    // zone whose clocks skip midnight still starts the week at that day's midnight.
    { label: "This Week", start: now.subtract({ days: 7 }).startOfDay() },
    { label: "This Month", start: now.with({ day: 1 }).startOfDay() },
  ].map(({ label, start }) => ({
    label,
    start: start.toInstant(),
    items: [] as ListNotification[],
  }));
  const older: NotificationGroup = { label: "Older", items: [] };

  for (const n of items) {
    const group = bounded.find(
      ({ start }) => Temporal.Instant.compare(n.createdAt, start) >= 0,
    );
    (group ?? older).items.push(n);
  }

  return [...bounded, older]
    .filter((group) => group.items.length > 0)
    .map(({ label, items }) => ({ label, items }));
}
