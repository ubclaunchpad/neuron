import { AVAILABILITY_SLOTS, SLOTS_PER_DAY } from "@/constants";
import { Temporal } from "@/lib/temporal";
import {
  doesShiftMatchAvailability,
  formatAvailabilityByDay,
  getShiftAvailabilitySlotRange,
  hasAnyAvailability,
} from "@/utils/availabilityUtils";
import { describe, expect, it } from "vitest";

const emptyAvailability = "0".repeat(AVAILABILITY_SLOTS);

function withSlots(slotIndexes: number[]) {
  const bits = emptyAvailability.split("");
  slotIndexes.forEach((index) => {
    bits[index] = "1";
  });
  return bits.join("");
}

describe("formatAvailabilityByDay", () => {
  it("returns Unavailable for invalid or empty input", () => {
    expect(formatAvailabilityByDay(undefined)).toBe("Unavailable");
    expect(formatAvailabilityByDay("101")).toBe("Unavailable");
    expect(formatAvailabilityByDay(emptyAvailability)).toBe("Unavailable");
  });

  it("formats a single contiguous range for a day", () => {
    // Monday 09:00-12:00 (slots 18-23 inclusive)
    const availability = withSlots(Array.from({ length: 6 }, (_, i) => 18 + i));

    const formatted = formatAvailabilityByDay(availability);

    expect(formatted).toContain("Mon 09:00-12:00");
    expect(formatted).toContain("Tue None");
    expect(formatted).not.toBe("Unavailable");
  });

  it("formats multiple ranges and multiple days", () => {
    // Monday 00:00-01:00 (slots 0-1) and 14:00-15:30 (slots 28-30)
    // Wednesday 18:00-20:00 (slots offset by 2 days)
    const mondaySlots = [0, 1, 28, 29, 30];
    const wednesdayOffset = SLOTS_PER_DAY * 2;
    const wednesdaySlots = [wednesdayOffset + 36, wednesdayOffset + 37];

    const availability = withSlots([...mondaySlots, ...wednesdaySlots]);

    const formatted = formatAvailabilityByDay(availability);

    expect(formatted).toContain("Mon 00:00-01:00; 14:00-15:30");
    expect(formatted).toContain("Wed 18:00-19:00");
    expect(formatted).toContain("Sun None");
  });
});

describe("hasAnyAvailability", () => {
  it("returns false for undefined, invalid, or all-zero bitstrings", () => {
    expect(hasAnyAvailability(undefined)).toBe(false);
    expect(hasAnyAvailability("101")).toBe(false);
    expect(hasAnyAvailability(emptyAvailability)).toBe(false);
  });

  it("returns true when at least one slot is set", () => {
    expect(hasAnyAvailability(withSlots([0]))).toBe(true);
    expect(hasAnyAvailability(withSlots([AVAILABILITY_SLOTS - 1]))).toBe(true);
  });
});

describe("doesShiftMatchAvailability", () => {
  it("matches an exact slot-aligned shift in America/Vancouver", () => {
    // 2026-01-05 is a Monday; PST is UTC-8. 09:00-10:00 local = 17:00-18:00Z.
    const startAt = Temporal.Instant.from("2026-01-05T17:00:00Z");
    const endAt = Temporal.Instant.from("2026-01-05T18:00:00Z");

    expect(getShiftAvailabilitySlotRange(startAt, endAt)).toEqual({
      startSlot: 18,
      slotCount: 2,
    });

    expect(
      doesShiftMatchAvailability(withSlots([18, 19]), startAt, endAt),
    ).toBe(true);
    expect(doesShiftMatchAvailability(withSlots([18]), startAt, endAt)).toBe(
      false,
    );
  });

  it("requires partial 30-minute boundary slots to be covered", () => {
    // Monday 09:15-10:15 PST -> touches slots 18 (09:00-09:30), 19 (09:30-10:00), 20 (10:00-10:30)
    const startAt = Temporal.Instant.from("2026-01-05T17:15:00Z");
    const endAt = Temporal.Instant.from("2026-01-05T18:15:00Z");

    expect(getShiftAvailabilitySlotRange(startAt, endAt)).toEqual({
      startSlot: 18,
      slotCount: 3,
    });

    expect(
      doesShiftMatchAvailability(withSlots([18, 19]), startAt, endAt),
    ).toBe(false);
    expect(
      doesShiftMatchAvailability(withSlots([18, 19, 20]), startAt, endAt),
    ).toBe(true);
  });

  it("handles PDT daylight saving time in America/Vancouver", () => {
    // 2026-07-06 is a Monday; PDT is UTC-7. 09:00-10:00 local = 16:00-17:00Z.
    const startAt = Temporal.Instant.from("2026-07-06T16:00:00Z");
    const endAt = Temporal.Instant.from("2026-07-06T17:00:00Z");

    expect(
      doesShiftMatchAvailability(withSlots([18, 19]), startAt, endAt),
    ).toBe(true);
  });

  it("wraps across Sunday night to Monday morning", () => {
    // 2026-01-11 is Sunday; 23:30 PST -> Mon 00:30 PST
    const startAt = Temporal.Instant.from("2026-01-12T07:30:00Z");
    const endAt = Temporal.Instant.from("2026-01-12T08:30:00Z");

    expect(getShiftAvailabilitySlotRange(startAt, endAt)).toEqual({
      startSlot: 6 * SLOTS_PER_DAY + 47,
      slotCount: 2,
    });

    expect(
      doesShiftMatchAvailability(
        withSlots([AVAILABILITY_SLOTS - 1, 0]),
        startAt,
        endAt,
      ),
    ).toBe(true);
    expect(
      doesShiftMatchAvailability(
        withSlots([AVAILABILITY_SLOTS - 1]),
        startAt,
        endAt,
      ),
    ).toBe(false);
  });
});
