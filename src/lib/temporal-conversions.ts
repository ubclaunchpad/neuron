import { Temporal } from "./temporal";
import { nullthy } from "./nullthy";

export function isoDateToJSDate(iso?: string | null): Date | undefined {
  if (nullthy(iso)) return undefined;
  const pd = Temporal.PlainDate.from(iso);
  return new Date(pd.year, pd.month - 1, pd.day);
}

/**
 * The picker date for "2026-09-05", or for the day an instant falls on in
 * `timeZone`. Older filter links carry instants. Undefined if it's neither.
 */
export function dayOrInstantToJSDate(
  raw: string | undefined,
  timeZone: string,
): Date | undefined {
  if (!raw) return undefined;
  try {
    return isoDateToJSDate(
      raw.length === 10
        ? raw
        : Temporal.Instant.from(raw)
            .toZonedDateTimeISO(timeZone)
            .toPlainDate()
            .toString(),
    );
  } catch {
    return undefined;
  }
}

/** The day a calendar picker shows, which it keeps as local midnight. */
export function jsDateToPlainDate(date: Date): Temporal.PlainDate {
  return new Temporal.PlainDate(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
}

export function jsDateToIsoDate(date: Date | null | undefined): string {
  return date ? jsDateToPlainDate(date).toString() : "";
}

export function timeToJSDate(time?: string): Date | undefined {
  if (!time) return undefined;
  const t = Temporal.PlainTime.from(time);
  return new Date(1970, 0, 1, t.hour, t.minute, t.second, t.millisecond);
}
