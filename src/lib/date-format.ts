import { NEURON_TIMEZONE } from "./constants";
import { Temporal } from "./temporal";
import { isSameTimeZone } from "./time-zone";

export const DATE_LOCALE = "en-CA" as const;

export type FormattableInstant = Temporal.Instant | Date;
export type FormattableDate = FormattableInstant | Temporal.PlainDate;

/** Required for an instant, which has no date or clock time without a zone. */
export interface DateFormatOptions {
  timeZone: string;
}

/** A calendar date is already local, so only instants take a zone. */
interface DateFormatter {
  (value: Temporal.PlainDate): string;
  (value: FormattableInstant, options: DateFormatOptions): string;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  key: string,
  options: Intl.DateTimeFormatOptions,
  timeZone: string,
): Intl.DateTimeFormat {
  const cacheKey = `${key}@${timeZone}`;
  let formatter = formatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(DATE_LOCALE, { ...options, timeZone });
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
  intl: Intl.DateTimeFormatOptions,
  options?: DateFormatOptions,
): string {
  if (value instanceof Temporal.PlainDate) {
    return value.toLocaleString(DATE_LOCALE, intl);
  }
  if (!options) throw new TypeError("Formatting an instant needs a time zone");
  return getFormatter(key, intl, options.timeZone).format(toEpochMs(value));
}

function dateFormatter(
  key: string,
  intl: Intl.DateTimeFormatOptions,
): DateFormatter {
  return (value: FormattableDate, options?: DateFormatOptions) =>
    formatDateValue(value, key, intl, options);
}

/** e.g. "5:30 p.m." */
export function formatTime(
  value: FormattableInstant,
  options: DateFormatOptions,
): string {
  return getFormatter(
    "time",
    { hour: "numeric", minute: "2-digit", hour12: true },
    options.timeZone,
  ).format(toEpochMs(value));
}

/** e.g. "9:30 a.m. – 10:30 a.m." */
export function formatTimeRange(
  start: FormattableInstant,
  end: FormattableInstant,
  options: DateFormatOptions,
): string {
  return `${formatTime(start, options)} – ${formatTime(end, options)}`;
}

/** e.g. "September 5, 2026" */
export const formatDate = dateFormatter("date", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

/** e.g. "Sep 5, 2026" */
export const formatShortDate = dateFormatter("shortDate", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

/** e.g. "Sep 5" */
export const formatMonthDay = dateFormatter("monthDay", {
  month: "short",
  day: "numeric",
});

/** e.g. "Saturday, September 5" */
export const formatWeekdayDate = dateFormatter("weekdayDate", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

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
  options: DateFormatOptions,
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
    options.timeZone,
  ).format(toEpochMs(value));
}

/** e.g. "September 2026" */
export const formatMonthYear = dateFormatter("monthYear", {
  month: "long",
  year: "numeric",
});

/** e.g. "Sat" or "Saturday" */
export function formatWeekday(
  value: Temporal.PlainDate,
  style?: "short" | "long",
): string;
export function formatWeekday(
  value: FormattableInstant,
  style: "short" | "long",
  options: DateFormatOptions,
): string;
export function formatWeekday(
  value: FormattableDate,
  style: "short" | "long" = "short",
  options?: DateFormatOptions,
): string {
  return formatDateValue(
    value,
    `weekday:${style}`,
    { weekday: style },
    options,
  );
}

/** e.g. "September 5, 2026 – September 20, 2026" (or single date when equal) */
export function formatDateRange(
  from: Temporal.PlainDate,
  to: Temporal.PlainDate,
): string {
  const fromLabel = formatDate(from);
  const toLabel = formatDate(to);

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
  now: Temporal.Instant,
  options: DateFormatOptions,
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

/**
 * e.g. "PDT", or "GMT+9" where English has no abbreviation. Browsers don't
 * agree on these, so render one only after hydration.
 */
export function formatTimeZoneAbbreviation(
  value: FormattableInstant,
  { timeZone }: DateFormatOptions,
): string {
  const parts = getFormatter(
    "timeZoneAbbreviation",
    { timeZoneName: "short" },
    timeZone,
  ).formatToParts(toEpochMs(value));
  return parts.find(({ type }) => type === "timeZoneName")?.value ?? timeZone;
}

/**
 * The abbreviation to show beside a time, or null in the scheduling zone,
 * where most people are and don't need it. Render it only after hydration.
 */
export function awayTimeZoneAbbreviation(
  value: FormattableInstant,
  { timeZone }: DateFormatOptions,
): string | null {
  return isSameTimeZone(timeZone, NEURON_TIMEZONE)
    ? null
    : formatTimeZoneAbbreviation(value, { timeZone });
}
