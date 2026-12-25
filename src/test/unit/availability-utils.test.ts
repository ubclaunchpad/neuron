import { AVAILABILITY_SLOTS, SLOTS_PER_DAY } from "@/constants";
import { Temporal } from "@/lib/temporal";
import { SaveAvailabilityInput } from "@/models/api/availability";
import {
  doesShiftMatchAvailability,
  formatAvailabilityByDay,
  getDayRanges,
  getShiftAvailabilitySlots,
  hasAnyAvailability,
  parseHoursPerWeek,
  setDayRange,
} from "@/utils/availabilityUtils";
import {
  isSameAnswer,
  toDraft,
} from "@/components/settings/pages/availability/draft";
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
  it("tells a missing answer apart from no available hours", () => {
    expect(formatAvailabilityByDay(undefined)).toBe("No answer");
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

describe("day ranges", () => {
  it("reads ranges up to the edges of a day without joining its neighbours", () => {
    const slots = withSlots([
      SLOTS_PER_DAY - 1,
      SLOTS_PER_DAY,
      SLOTS_PER_DAY + 1,
      SLOTS_PER_DAY + 4,
    ]);
    expect(getDayRanges(slots, 0)).toEqual([{ start: 47, end: 48 }]);
    expect(getDayRanges(slots, 1)).toEqual([
      { start: 0, end: 2 },
      { start: 4, end: 5 },
    ]);
    expect(getDayRanges(slots, 6)).toEqual([]);
  });

  it("sets a range on one day only", () => {
    const range = { start: 20, end: 24 };
    const slots = setDayRange(emptyAvailability, 6, range, true);
    expect(slots).toHaveLength(AVAILABILITY_SLOTS);
    expect(getDayRanges(slots, 6)).toEqual([range]);
    expect(getDayRanges(slots, 5)).toEqual([]);
    expect(setDayRange(slots, 6, range, false)).toBe(emptyAvailability);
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

    expect(getShiftAvailabilitySlots(startAt, endAt)).toEqual([18, 19]);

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

    expect(getShiftAvailabilitySlots(startAt, endAt)).toEqual([18, 19, 20]);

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

  it("handles fall-back DST transitions without wrapping the week", () => {
    // 2025-11-02 in America/Vancouver falls back at 02:00 PDT -> 01:00 PST (09:00Z).
    // Sun 01:00 = slot 290, Sun 01:30 = slot 291.
    const sun0100Slot = 6 * SLOTS_PER_DAY + 2;
    const sun0130Slot = 6 * SLOTS_PER_DAY + 3;

    // 30-minute shift ending right at the fall-back instant (01:30 PDT -> 01:00 PST)
    const fallBack30Start = Temporal.Instant.from("2025-11-02T08:30:00Z");
    const fallBack30End = Temporal.Instant.from("2025-11-02T09:00:00Z");
    expect(getShiftAvailabilitySlots(fallBack30Start, fallBack30End)).toEqual([
      sun0130Slot,
    ]);
    expect(
      doesShiftMatchAvailability(
        withSlots([sun0130Slot]),
        fallBack30Start,
        fallBack30End,
      ),
    ).toBe(true);

    // 60-minute shift spanning 01:30 PDT -> 01:30 PST covers both 01:30 and repeated 01:00
    const fallBack60Start = Temporal.Instant.from("2025-11-02T08:30:00Z");
    const fallBack60End = Temporal.Instant.from("2025-11-02T09:30:00Z");
    expect(
      getShiftAvailabilitySlots(fallBack60Start, fallBack60End).sort(
        (a, b) => a - b,
      ),
    ).toEqual([sun0100Slot, sun0130Slot]);
    expect(
      doesShiftMatchAvailability(
        withSlots([sun0130Slot]),
        fallBack60Start,
        fallBack60End,
      ),
    ).toBe(false);
    expect(
      doesShiftMatchAvailability(
        withSlots([sun0100Slot, sun0130Slot]),
        fallBack60Start,
        fallBack60End,
      ),
    ).toBe(true);
  });

  it("handles spring-forward DST transitions without requiring skipped wall-clock slots", () => {
    // 2025-03-09 in America/Vancouver springs forward at 02:00 PST -> 03:00 PDT (10:00Z).
    // Sun 01:30 PST -> Sun 03:30 PDT spans 60 elapsed minutes across slots 291 and 294 only.
    const sun0130Slot = 6 * SLOTS_PER_DAY + 3;
    const sun0300Slot = 6 * SLOTS_PER_DAY + 6;
    const startAt = Temporal.Instant.from("2025-03-09T09:30:00Z");
    const endAt = Temporal.Instant.from("2025-03-09T10:30:00Z");

    expect(getShiftAvailabilitySlots(startAt, endAt)).toEqual([
      sun0130Slot,
      sun0300Slot,
    ]);
    expect(
      doesShiftMatchAvailability(
        withSlots([sun0130Slot, sun0300Slot]),
        startAt,
        endAt,
      ),
    ).toBe(true);
    expect(
      doesShiftMatchAvailability(withSlots([sun0130Slot]), startAt, endAt),
    ).toBe(false);
  });

  it("wraps across Sunday night to Monday morning", () => {
    // 2026-01-11 is Sunday; 23:30 PST -> Mon 00:30 PST
    const startAt = Temporal.Instant.from("2026-01-12T07:30:00Z");
    const endAt = Temporal.Instant.from("2026-01-12T08:30:00Z");

    expect(getShiftAvailabilitySlots(startAt, endAt)).toEqual([
      6 * SLOTS_PER_DAY + 47,
      0,
    ]);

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

  it("returns false for zero-length or reversed intervals", () => {
    const t = Temporal.Instant.from("2026-01-05T17:00:00Z");
    expect(getShiftAvailabilitySlots(t, t)).toEqual([]);
    expect(
      doesShiftMatchAvailability("1".repeat(AVAILABILITY_SLOTS), t, t),
    ).toBe(false);
  });
});

describe("parseHoursPerWeek", () => {
  it("reads blank as no limit and digits as the limit", () => {
    expect(parseHoursPerWeek("")).toBeNull();
    expect(parseHoursPerWeek("  ")).toBeNull();
    expect(parseHoursPerWeek("0")).toBe(0);
    expect(parseHoursPerWeek(" 08 ")).toBe(8);
    expect(parseHoursPerWeek("200")).toBe(200);
    expect(parseHoursPerWeek(String(2 ** 31 - 1))).toBe(2 ** 31 - 1);
  });

  it("rejects anything but a whole number", () => {
    for (const text of ["7.5", "-2", "-0", "abc", "1e3", "4 hours"]) {
      expect(parseHoursPerWeek(text)).toBeUndefined();
    }
    expect(parseHoursPerWeek(String(2 ** 31))).toBeUndefined();
  });
});

describe("availability drafts", () => {
  const monday = setDayRange(
    emptyAvailability,
    0,
    { start: 18, end: 24 },
    true,
  );

  it("turns a saved answer into a draft, with blank hours for no limit", () => {
    expect(toDraft(null)).toEqual({ slots: null, hoursPerWeek: "" });
    expect(toDraft({ slots: monday, hoursPerWeek: null })).toEqual({
      slots: monday,
      hoursPerWeek: "",
    });
    expect(toDraft({ slots: monday, hoursPerWeek: 6 })).toEqual({
      slots: monday,
      hoursPerWeek: "6",
    });
  });

  it("compares the answer a draft would save", () => {
    const saved = { slots: monday, hoursPerWeek: "8" };
    expect(isSameAnswer({ slots: monday, hoursPerWeek: "08" }, saved)).toBe(
      true,
    );
    expect(isSameAnswer({ slots: monday, hoursPerWeek: "9" }, saved)).toBe(
      false,
    );
    expect(isSameAnswer({ slots: monday, hoursPerWeek: "8.5" }, saved)).toBe(
      false,
    );
    expect(
      isSameAnswer({ slots: emptyAvailability, hoursPerWeek: "8" }, saved),
    ).toBe(false);
  });

  it("ignores hours when no day is on, since they aren't saved", () => {
    expect(
      isSameAnswer(
        { slots: emptyAvailability, hoursPerWeek: "8" },
        { slots: emptyAvailability, hoursPerWeek: "" },
      ),
    ).toBe(true);
  });

  it("tells an unanswered term from one taken off", () => {
    expect(
      isSameAnswer(
        { slots: emptyAvailability, hoursPerWeek: "" },
        { slots: null, hoursPerWeek: "" },
      ),
    ).toBe(false);
  });
});

describe("SaveAvailabilityInput", () => {
  const input = (hoursPerWeek: number | null) => ({
    termId: "00000000-0000-4000-8000-000000000000",
    slots: emptyAvailability,
    hoursPerWeek,
  });

  it("takes any whole, non-negative number of weekly hours", () => {
    for (const hours of [null, 0, 6, 200]) {
      expect(SaveAvailabilityInput.safeParse(input(hours)).success).toBe(true);
    }
    for (const hours of [-1, 2.5, 2 ** 31]) {
      expect(SaveAvailabilityInput.safeParse(input(hours)).success).toBe(false);
    }
  });
});
