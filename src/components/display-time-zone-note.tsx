"use client";

import { TypographySmall } from "@/components/ui/typography";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { isSameTimeZone, timeZoneLabel } from "@/lib/time-zone";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";

/**
 * Names the zone of a page full of times. Shown only away from the scheduling
 * zone, where most people are and don't need the label.
 */
export function DisplayTimeZoneNote() {
  const timeZone = useDisplayTimeZone();
  if (isSameTimeZone(timeZone, NEURON_TIMEZONE)) return null;
  return (
    <TypographySmall tone="muted">
      Times in {timeZoneLabel(timeZone)}
    </TypographySmall>
  );
}
