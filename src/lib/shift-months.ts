import { NEURON_TIMEZONE } from "./constants";
import { Temporal } from "./temporal";

// The client picks months and the server resolves their bounds. Both must use
// Neuron's time zone, or shifts near a month edge land in a month nobody asked for.

const monthOf = (instant: Temporal.Instant) =>
  instant.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate().toPlainYearMonth();

const startOfMonth = (month: Temporal.PlainYearMonth) =>
  month.toPlainDate({ day: 1 }).toZonedDateTime(NEURON_TIMEZONE).toInstant();

/** The `YYYY-MM` cursors whose windows cover the range, both ends included. */
export function shiftMonthsInRange(
  start: Temporal.Instant,
  end: Temporal.Instant,
): string[] {
  const last = monthOf(end);
  const months: string[] = [];
  for (
    let month = monthOf(start);
    Temporal.PlainYearMonth.compare(month, last) <= 0;
    month = month.add({ months: 1 })
  ) {
    months.push(month.toString());
  }
  return months;
}

export function offsetShiftMonth(cursor: string, months: number): string {
  return Temporal.PlainYearMonth.from(cursor).add({ months }).toString();
}

/** The instants a `YYYY-MM` cursor covers. The end is exclusive. */
export function shiftMonthWindow(cursor: string) {
  const month = Temporal.PlainYearMonth.from(cursor);
  return {
    start: startOfMonth(month),
    endExclusive: startOfMonth(month.add({ months: 1 })),
  };
}
