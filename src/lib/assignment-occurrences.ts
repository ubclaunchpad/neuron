import { RRuleTemporal } from "rrule-temporal";
import { Temporal } from "@/lib/temporal";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  isSlotAvailable,
  isValidAvailabilityBitstring,
} from "@/utils/availabilityUtils";
import type { AvailabilityStatus } from "@/models/assignment";

export type AssignmentOccurrence = {
  startAt: Temporal.Instant;
  endAt: Temporal.Instant;
  date: string;
};

export function assignmentOccurrences(input: {
  rrule: string;
  durationMinutes: number;
  effectiveStart: string | null;
  effectiveEnd: string | null;
  termStart: string;
  termEnd: string;
  blackouts: { startsOn: string; endsOn: string }[];
  canceledDates: string[];
}): AssignmentOccurrence[] {
  const options = new RRuleTemporal({ rruleString: input.rrule }).options();
  const timeZone = options.tzid ?? NEURON_TIMEZONE;
  const time = new Temporal.PlainTime(
    options.byHour?.[0] ?? 0,
    options.byMinute?.[0] ?? 0,
    options.bySecond?.[0] ?? 0,
  );
  const start = input.effectiveStart ?? input.termStart;
  const end = input.effectiveEnd ?? input.termEnd;
  const zoned = (date: string) =>
    Temporal.PlainDate.from(date).toZonedDateTime({
      timeZone,
      plainTime: time,
    });
  // Explicit-date schedules must not inherit the placeholder DTSTART occurrence.
  const dates =
    options.freq === "YEARLY" && options.rDate?.length
      ? options.rDate
      : new RRuleTemporal({
          ...options,
          dtstart: zoned(start),
          until: zoned(end),
        }).all();
  return dates.flatMap((date) => {
    const localDate = date.toPlainDate().toString();
    if (
      localDate < start ||
      localDate > end ||
      input.canceledDates.includes(localDate) ||
      input.blackouts.some(
        (b) => b.startsOn <= localDate && b.endsOn >= localDate,
      )
    )
      return [];
    return [
      {
        startAt: date.toInstant(),
        endAt: date.add({ minutes: input.durationMinutes }).toInstant(),
        date: localDate,
      },
    ];
  });
}

export function assignmentAvailability(
  availability: string | undefined,
  occurrences: AssignmentOccurrence[],
): AvailabilityStatus {
  if (!availability || !isValidAvailabilityBitstring(availability))
    return "unknown";
  for (const occurrence of occurrences) {
    let slot = occurrence.startAt.toZonedDateTimeISO(NEURON_TIMEZONE);
    slot = slot.with({
      minute: Math.floor(slot.minute / 30) * 30,
      second: 0,
      millisecond: 0,
      microsecond: 0,
      nanosecond: 0,
    });
    while (Temporal.Instant.compare(slot.toInstant(), occurrence.endAt) < 0) {
      if (
        !isSlotAvailable(
          availability,
          slot.dayOfWeek - 1,
          slot.hour * 2 + Math.floor(slot.minute / 30),
        )
      )
        return "unavailable";
      slot = slot.add({ minutes: 30 });
    }
  }
  return "available";
}

export function overlappingAssignment(
  a: AssignmentOccurrence,
  b: AssignmentOccurrence,
) {
  return (
    Temporal.Instant.compare(a.startAt, b.endAt) < 0 &&
    Temporal.Instant.compare(a.endAt, b.startAt) > 0
  );
}
