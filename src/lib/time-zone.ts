import { NEURON_TIMEZONE } from "./constants";
import { Temporal } from "./temporal";

/** Remembers the browser's zone so the server can render the same times. */
export const TIME_ZONE_COOKIE = "neuron-time-zone";
/** The saved zone this browser is too old to know, if any. */
export const UNKNOWN_TIME_ZONE_COOKIE = "neuron-unknown-time-zone";

/** Whether this runtime knows `value` as a named zone. Fixed offsets don't count. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !/^[a-z]/i.test(value)) return false;
  try {
    // Both have to know it. `Intl` also takes "PST", which Temporal can't
    // convert. Temporal also takes a time with a zone, "T12:00[Asia/Tokyo]".
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(value);
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether two names mean one zone. Some browsers report an older name, such as
 * "Canada/Pacific" for "America/Vancouver", so don't compare names with `===`.
 */
export function isSameTimeZone(a: string, b: string): boolean {
  if (a === b) return true;
  const epoch = Temporal.Instant.fromEpochMilliseconds(0);
  try {
    return epoch.toZonedDateTimeISO(a).equals(epoch.toZonedDateTimeISO(b));
  } catch {
    // An older browser may not know a zone saved from another one.
    return false;
  }
}

/**
 * The zone to use for someone whose browser isn't here to ask, such as the
 * recipient of an email. People who never chose one get the scheduling zone.
 * An older name becomes the current one, which labels take their city from:
 * "Canada/Eastern" is "America/Toronto".
 */
export function resolveTimeZone(saved: string | null | undefined): string {
  if (!isTimeZone(saved) || isSameTimeZone(saved, NEURON_TIMEZONE))
    return NEURON_TIMEZONE;
  return new Intl.DateTimeFormat("en", {
    timeZone: saved,
  }).resolvedOptions().timeZone;
}

/**
 * The offset someone typed, as "+HH:MM" or "-HH:MM". Reads "UTC+9", "GMT-3:30",
 * "+0530", and "UTC" itself. Null for anything else, such as a city.
 */
export function parseUtcOffset(text: string): string | null {
  const match =
    /^(?:(?:UTC|GMT)\s*)?(?:([+-])\s*(\d{1,2})(?::?([0-5]\d))?)?$/i.exec(
      text.trim().replace(/[−–]/, "-"),
    );
  if (!match?.[0]) return null;
  const [, sign = "+", hours = "0", minutes = "00"] = match;
  const offset = `${hours.padStart(2, "0")}:${minutes}`;
  return offset === "00:00" ? "+00:00" : `${sign}${offset}`;
}

/** The named zone that stays at a whole-hour offset, e.g. "Etc/GMT+12" for -12. */
export function fixedOffsetTimeZone(hours: number): string {
  // These names count hours west of Greenwich, so their sign is reversed.
  return `Etc/GMT${hours >= 0 ? "-" : "+"}${Math.abs(hours)}`;
}

// V8 still lists these zones under names their cities no longer go by.
const RENAMED_CITIES: Record<string, string> = {
  "America/Godthab": "Nuuk",
  "Asia/Calcutta": "Kolkata",
  "Asia/Katmandu": "Kathmandu",
  "Asia/Rangoon": "Yangon",
  "Asia/Saigon": "Ho Chi Minh",
  "Atlantic/Faeroe": "Faroe",
  "Europe/Kiev": "Kyiv",
  "Pacific/Enderbury": "Kanton",
};

/** e.g. "Buenos Aires" for "America/Argentina/Buenos_Aires" */
export function timeZoneCity(timeZone: string): string {
  const fixed = /^Etc\/GMT([+-])([1-9]\d*)$/.exec(timeZone);
  if (fixed) return `UTC${fixed[1] === "+" ? "−" : "+"}${fixed[2]}`;
  return (
    RENAMED_CITIES[timeZone] ??
    timeZone.slice(timeZone.lastIndexOf("/") + 1).replaceAll("_", " ")
  );
}

/**
 * e.g. " (Toronto time)", or nothing in the scheduling zone, where most people
 * are and don't need the label.
 */
export function timeZoneSuffix(timeZone: string): string {
  return isSameTimeZone(timeZone, NEURON_TIMEZONE)
    ? ""
    : ` (${timeZoneLabel(timeZone)})`;
}

/**
 * e.g. " Tokyo time", after a class's wall times when the viewer is elsewhere.
 * Each schedule keeps the zone it was planned in.
 */
export function classTimeZoneSuffix(
  classTimeZone: string,
  viewerTimeZone: string,
): string {
  return isSameTimeZone(classTimeZone, viewerTimeZone)
    ? ""
    : ` ${timeZoneLabel(classTimeZone)}`;
}

/**
 * e.g. "Vancouver time". Comes from the zone's name, since the names in `Intl`
 * differ between runtimes and would not match during hydration.
 */
export function timeZoneLabel(timeZone: string): string {
  const city = timeZoneCity(timeZone);
  // "UTC" and "UTC−12" already read as zones.
  return !timeZone.includes("/") || timeZone.startsWith("Etc/")
    ? city
    : `${city} time`;
}
