import { Temporal } from "./temporal";

export const DATE_LOCALE = "en-CA" as const;

export type FormattableInstant = Temporal.Instant | Date;
export type FormattableDate = Temporal.Instant | Temporal.PlainDate | Date;

export interface DateFormatOptions {
  timeZone?: string;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  key: string,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
): Intl.DateTimeFormat {
  const cacheKey = timeZone ? `${key}@${timeZone}` : key;
  let formatter = formatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(
      DATE_LOCALE,
      timeZone ? { ...options, timeZone } : options,
    );
    formatterCache.set(cacheKey, formatter);
  }
  return formatter;
}

function toEpochMs(value: FormattableInstant): number {
  return value instanceof Date ? value.getTime() : value.epochMilliseconds;
}

function formatDateValue(
  value: FormattableDate,
  key: string,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
): string {
  if (value instanceof Temporal.PlainDate) {
    return value.toLocaleString(DATE_LOCALE, options);
  }
  return getFormatter(key, options, timeZone).format(toEpochMs(value));
}

/** e.g. "5:30 p.m." */
export function formatTime(
  value: FormattableInstant,
  options?: DateFormatOptions,
): string {
  return getFormatter(
    "time",
    { hour: "numeric", minute: "2-digit", hour12: true },
    options?.timeZone,
  ).format(toEpochMs(value));
}

/** e.g. "9:30 a.m. – 10:30 a.m." */
export function formatTimeRange(
  start: FormattableInstant,
  end: FormattableInstant,
  options?: DateFormatOptions,
): string {
  return `${formatTime(start, options)} – ${formatTime(end, options)}`;
}

/** e.g. "September 5, 2026" */
export function formatDate(
  value: FormattableDate,
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    "date",
    { year: "numeric", month: "long", day: "numeric" },
    options?.timeZone,
  );
}

/** e.g. "Sep 5, 2026" */
export function formatShortDate(
  value: FormattableDate,
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    "shortDate",
    { year: "numeric", month: "short", day: "numeric" },
    options?.timeZone,
  );
}

/** e.g. "Sep 5" */
export function formatMonthDay(
  value: FormattableDate,
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    "monthDay",
    { month: "short", day: "numeric" },
    options?.timeZone,
  );
}

/** e.g. "Saturday, September 5" */
export function formatWeekdayDate(
  value: FormattableDate,
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    "weekdayDate",
    { weekday: "long", month: "long", day: "numeric" },
    options?.timeZone,
  );
}

/** e.g. "Sat, Sep 5" (with `showMonth`) or "Sat 5" */
export function formatDayHeading(
  date: Temporal.PlainDate,
  options?: { showMonth?: boolean },
): string {
  if (options?.showMonth) {
    return date.toLocaleString(DATE_LOCALE, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }
  return `${date.toLocaleString(DATE_LOCALE, { weekday: "short" })} ${date.day}`;
}

/** e.g. "Sep 5, 5:30 p.m." */
export function formatDateTime(
  value: FormattableInstant,
  options?: DateFormatOptions,
): string {
  return getFormatter(
    "dateTime",
    {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    },
    options?.timeZone,
  ).format(toEpochMs(value));
}

/** e.g. "September 2026" */
export function formatMonthYear(
  value: FormattableDate,
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    "monthYear",
    { month: "long", year: "numeric" },
    options?.timeZone,
  );
}

/** Avoid Intl.formatRange's runtime-dependent punctuation during hydration. */
export function formatMonthYearRange(
  start: Temporal.PlainDate,
  end: Temporal.PlainDate,
): string {
  const startLabel = formatMonthYear(start);
  const endLabel = formatMonthYear(end);
  return startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
}

/** e.g. "Sat" or "Saturday" */
export function formatWeekday(
  value: FormattableDate,
  style: "short" | "long" = "short",
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    `weekday:${style}`,
    { weekday: style },
    options?.timeZone,
  );
}

/** e.g. "September 5, 2026 – September 20, 2026" (or single date when equal) */
export function formatDateRange(
  from: FormattableDate,
  to: FormattableDate,
  options?: DateFormatOptions,
): string {
  const fromLabel = formatDate(from, options);
  const toLabel = formatDate(to, options);

  if (fromLabel === toLabel) return fromLabel;
  return `${fromLabel} – ${toLabel}`;
}

/** e.g. "45 mins", "1 hour", "1 hr 30 min" */
export function formatDuration(
  start: Temporal.Instant,
  end: Temporal.Instant,
): string {
  const minutes = Math.trunc(start.until(end).total({ unit: "minutes" }));
  if (minutes < 60) return `${minutes} min${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours} hour${hours > 1 ? "s" : ""}`;
  return `${hours} hr ${mins} min`;
}

/** e.g. "0m", "20m", "1h", "2h 15m" */
export function formatElapsed(
  start: Temporal.Instant,
  end: Temporal.Instant,
): string {
  const minutes = Math.max(
    0,
    Math.floor(start.until(end).total({ unit: "minutes" })),
  );
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/** e.g. "just now", "5m ago", "2h ago", "3d ago", or short date after 7 days */
export function formatRelativeTime(
  instant: Temporal.Instant,
  now: Temporal.Instant = Temporal.Now.instant(),
  options?: DateFormatOptions,
): string {
  const seconds = Math.floor(instant.until(now).total({ unit: "seconds" }));

  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatShortDate(instant, options);
}
