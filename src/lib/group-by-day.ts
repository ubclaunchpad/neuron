import type { Temporal } from "./temporal";

/** Groups items by the day they start on in `timeZone`, keeping their order. */
export function groupByDay<TItem>(
  items: readonly TItem[],
  startOf: (item: TItem) => Temporal.Instant,
  timeZone: string,
): { date: Temporal.PlainDate; items: TItem[] }[] {
  const groups = new Map<
    string,
    { date: Temporal.PlainDate; items: TItem[] }
  >();
  for (const item of items) {
    const date = startOf(item).toZonedDateTimeISO(timeZone).toPlainDate();
    const group = groups.get(date.toString());
    if (group) group.items.push(item);
    else groups.set(date.toString(), { date, items: [item] });
  }
  return Array.from(groups.values());
}
