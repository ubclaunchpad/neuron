import { AVAILABILITY_SLOTS, DAYS_PER_WEEK, SLOTS_PER_DAY } from "@/constants";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { Temporal } from "@/lib/temporal";

/**
 * Validates that a bitstring is the correct format for availability
 */
export function isValidAvailabilityBitstring(bitstring: string): boolean {
  return bitstring?.length === AVAILABILITY_SLOTS && /^[01]+$/.test(bitstring);
}

/**
 * Returns true if the availability bitstring is valid and has at least one available slot.
 */
export function hasAnyAvailability(bitstring: string | undefined): boolean {
  return (
    !!bitstring &&
    isValidAvailabilityBitstring(bitstring) &&
    bitstring.includes("1")
  );
}

/**
 * Computes the 0-based weekly slot start index (Mon 00:00 = 0 .. Sun 23:30 = 335)
 * and number of 30-minute slots covered by [startAt, endAt) in the given timezone.
 */
export function getShiftAvailabilitySlotRange(
  startAt: Temporal.Instant,
  endAt: Temporal.Instant,
  timeZone: string = NEURON_TIMEZONE,
): { startSlot: number; slotCount: number } {
  const localStart = startAt.toZonedDateTimeISO(timeZone);
  const localEnd = endAt.toZonedDateTimeISO(timeZone);

  // Temporal dayOfWeek is 1 (Mon) .. 7 (Sun), matching DAY_LABELS (Mon = 0 .. Sun = 6).
  const startDay = localStart.dayOfWeek - 1;
  const startMinutes = localStart.hour * 60 + localStart.minute;
  const startSlot = startDay * SLOTS_PER_DAY + Math.floor(startMinutes / 30);

  const endDay = localEnd.dayOfWeek - 1;
  const endHasSubMinute =
    localEnd.second > 0 ||
    localEnd.millisecond > 0 ||
    localEnd.microsecond > 0 ||
    localEnd.nanosecond > 0;
  const endMinutes =
    localEnd.hour * 60 + localEnd.minute + (endHasSubMinute ? 1 : 0);
  const endSlotRaw = endDay * SLOTS_PER_DAY + Math.ceil(endMinutes / 30);

  const rawCount =
    endSlotRaw > startSlot
      ? endSlotRaw - startSlot
      : endSlotRaw < startSlot
        ? AVAILABILITY_SLOTS - startSlot + endSlotRaw
        : 1;

  return {
    startSlot,
    slotCount: Math.min(AVAILABILITY_SLOTS, Math.max(1, rawCount)),
  };
}

/**
 * Checks whether every 30-minute slot spanned by [startAt, endAt) is marked available ('1').
 */
export function doesShiftMatchAvailability(
  bitstring: string | undefined,
  startAt: Temporal.Instant,
  endAt: Temporal.Instant,
  timeZone: string = NEURON_TIMEZONE,
): boolean {
  if (!bitstring || !isValidAvailabilityBitstring(bitstring)) {
    return false;
  }

  const { startSlot, slotCount } = getShiftAvailabilitySlotRange(
    startAt,
    endAt,
    timeZone,
  );
  const doubled = bitstring + bitstring;
  for (let i = 0; i < slotCount; i++) {
    if (doubled[startSlot + i] !== "1") {
      return false;
    }
  }
  return true;
}

function assertValidDayIndex(dayIndex: number): void {
  if (dayIndex < 0 || dayIndex >= DAYS_PER_WEEK) {
    throw new Error(`Invalid day index: ${dayIndex}. Must be 0-6.`);
  }
}

function assertValidTimeSlotIndex(timeSlotIndex: number): void {
  if (timeSlotIndex < 0 || timeSlotIndex >= SLOTS_PER_DAY) {
    throw new Error(`Invalid time slot index: ${timeSlotIndex}. Must be 0-17.`);
  }
}

/**
 * Converts day index and time slot index to bitstring index
 */
export function getSlotIndex(dayIndex: number, timeSlotIndex: number): number {
  assertValidDayIndex(dayIndex);
  assertValidTimeSlotIndex(timeSlotIndex);
  return dayIndex * SLOTS_PER_DAY + timeSlotIndex;
}

/**
 * Converts bitstring index back to day and time slot indices
 */
export function getSlotPosition(bitIndex: number): {
  dayIndex: number;
  timeSlotIndex: number;
} {
  assertValidDayIndex(bitIndex);
  const dayIndex = Math.floor(bitIndex / SLOTS_PER_DAY);
  const timeSlotIndex = bitIndex % SLOTS_PER_DAY;
  return { dayIndex, timeSlotIndex };
}

/**
 * Checks if a specific time slot is available
 */
export function isSlotAvailable(
  bitstring: string | string[],
  dayIndex: number,
  timeSlotIndex: number,
): boolean {
  // Dont validate bitstring, it's expensive to join and split
  assertValidDayIndex(dayIndex);
  assertValidTimeSlotIndex(timeSlotIndex);
  const index = getSlotIndex(dayIndex, timeSlotIndex);
  return bitstring[index] === "1";
}

/**
 * Sets availability for a specific time slot
 */
export function setSlotAvailability(
  bitstring: string | string[],
  dayIndex: number,
  timeSlotIndex: number,
  available: boolean,
): string {
  // Dont validate bitstring, it's expensive to join and split
  assertValidDayIndex(dayIndex);
  assertValidTimeSlotIndex(timeSlotIndex);
  const index = getSlotIndex(dayIndex, timeSlotIndex);
  const bits = Array.isArray(bitstring) ? bitstring : bitstring.split("");
  bits[index] = available ? "1" : "0";
  return bits.join("");
}

/**
 * Toggles availability for a specific time slot
 */
export function toggleSlotAvailability(
  bitstring: string | string[],
  dayIndex: number,
  timeSlotIndex: number,
): string {
  // Dont validate bitstring, it's expensive to join and split
  assertValidDayIndex(dayIndex);
  assertValidTimeSlotIndex(timeSlotIndex);
  const currentlyAvailable = isSlotAvailable(
    bitstring,
    dayIndex,
    timeSlotIndex,
  );
  return setSlotAvailability(
    bitstring,
    dayIndex,
    timeSlotIndex,
    !currentlyAvailable,
  );
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function formatTime(slotIndex: number): string {
  const minutes = slotIndex * 30;
  const hours = Math.floor(minutes / 60)
    .toString()
    .padStart(2, "0");
  const mins = (minutes % 60).toString().padStart(2, "0");
  return `${hours}:${mins}`;
}

/**
 * Format a bitstring into human-friendly daily ranges.
 * Example: "Mon 09:00-12:00; 14:00-16:30 | Tue None | Wed 18:00-20:00"
 */
export function formatAvailabilityByDay(
  bitstring: string | undefined,
  dayLabels: readonly string[] = DAY_LABELS,
): string {
  if (!bitstring || !isValidAvailabilityBitstring(bitstring)) {
    return "Unavailable";
  }

  const dayStrings: string[] = [];
  let hasAnyAvailability = false;

  for (let day = 0; day < DAYS_PER_WEEK; day++) {
    const start = day * SLOTS_PER_DAY;
    const end = start + SLOTS_PER_DAY;
    const dayBits = bitstring.slice(start, end);

    const ranges: string[] = [];
    let rangeStart: number | null = null;

    for (let i = 0; i <= SLOTS_PER_DAY; i++) {
      const bit = dayBits[i] ?? "0";
      const isAvailable = bit === "1";

      if (isAvailable && rangeStart === null) {
        rangeStart = i;
      }

      if (rangeStart !== null && (!isAvailable || i === SLOTS_PER_DAY)) {
        ranges.push(`${formatTime(rangeStart)}-${formatTime(i)}`);
        rangeStart = null;
      }
    }

    if (ranges.length > 0) {
      hasAnyAvailability = true;
      dayStrings.push(
        `${dayLabels[day] ?? `Day ${day + 1}`} ${ranges.join("; ")}`,
      );
    } else {
      dayStrings.push(`${dayLabels[day] ?? `Day ${day + 1}`} None`);
    }
  }

  if (!hasAnyAvailability) {
    return "Unavailable";
  }

  return dayStrings.join(" | ");
}
