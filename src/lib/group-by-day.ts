import { Temporal } from "@/lib/temporal";

/** Groups items under the local calendar day they start on, keeping their order. */
export function groupByDay<TItem>(
  items: readonly TItem[],
  getStart: (item: TItem) => Temporal.Instant,
  timeZone = Temporal.Now.timeZoneId(),
) {
  const groups = new Map<
    string,
    { date: Temporal.PlainDate; items: TItem[] }
  >();

  for (const item of items) {
    const date = getStart(item).toZonedDateTimeISO(timeZone).toPlainDate();
    const group = groups.get(date.toString());
    if (group) group.items.push(item);
    else groups.set(date.toString(), { date, items: [item] });
  }

  return Array.from(groups.values());
}
