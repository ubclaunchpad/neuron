import { Temporal } from "./temporal";

export function parseScheduleDate(value: string): Temporal.PlainDate | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

export function closestScheduleDay(
  dates: readonly Temporal.PlainDate[],
  selected: Temporal.PlainDate,
): Temporal.PlainDate | null {
  let closest: Temporal.PlainDate | null = null;
  let closestDistance = Infinity;
  for (const date of dates) {
    const distance = Math.abs(
      selected.until(date, { largestUnit: "days" }).days,
    );
    if (
      distance < closestDistance ||
      (distance === closestDistance &&
        closest &&
        Temporal.PlainDate.compare(date, closest) > 0)
    ) {
      closest = date;
      closestDistance = distance;
    }
  }
  return closest;
}
