"use client";

import { useIsHydrated } from "@/hooks/use-is-hydrated";
import { awayTimeZoneAbbreviation } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import { timeZoneLabel } from "@/lib/time-zone";

/**
 * e.g. "GMT+9" for a time shown away from the scheduling zone, or null there.
 * Null on the server and while hydrating, since runtimes disagree on names.
 */
export function useAwayTimeZoneAbbreviation(
  at: Temporal.Instant | undefined,
  timeZone: string | undefined,
): string | null {
  const isHydrated = useIsHydrated();
  if (!isHydrated || !at || !timeZone) return null;
  return awayTimeZoneAbbreviation(at, { timeZone });
}

/**
 * Shows the abbreviation and reads the zone's name, e.g. "Tokyo time", since
 * screen readers spell out or misread abbreviations like "CST" and "GMT-12".
 * The name can't be selected, so copied text reads "GMT+9" alone.
 */
export function TimeZoneAbbreviation({
  abbreviation,
  timeZone,
}: {
  abbreviation: string;
  timeZone: string;
}) {
  return (
    <>
      <span aria-hidden="true">{abbreviation}</span>
      <span className="sr-only select-none">{timeZoneLabel(timeZone)}</span>
    </>
  );
}
