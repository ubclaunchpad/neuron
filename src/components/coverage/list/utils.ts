import { Temporal } from "@/lib/temporal";
import type { CoverageListItem } from "./coverage-page-context";

export function groupCoverageItemsByDay(
  items: readonly CoverageListItem[],
  timeZone = Temporal.Now.timeZoneId(),
) {
  const groups = new Map<
    string,
    { date: Temporal.PlainDate; items: CoverageListItem[] }
  >();

  items.forEach((item) => {
    const day = item.shift.startAt.toZonedDateTimeISO(timeZone).toPlainDate();
    const key = day.toString();
    const group = groups.get(key) ?? { date: day, items: [] };
    group.items.push(item);
    groups.set(key, group);
  });

  return Array.from(groups.values());
}
