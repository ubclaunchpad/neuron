import {
  copyDay,
  moveStart,
  nextRange,
  setDayRanges,
} from "@/components/availability/day-hours";
import { EMPTY_AVAILABILITY } from "@/constants";
import { getDayRanges } from "@/utils/availabilityUtils";
import { describe, expect, it } from "vitest";

describe("day hours", () => {
  it("moves the end along when a start passes it", () => {
    const nineToFive = { start: 18, end: 34 };
    expect(moveStart(nineToFive, 20, 48)).toEqual({ start: 20, end: 34 });
    // 6 PM keeps the eight hours only up to midnight.
    expect(moveStart(nineToFive, 36, 48)).toEqual({ start: 36, end: 48 });
    expect(moveStart({ start: 18, end: 20 }, 34, 48)).toEqual({
      start: 34,
      end: 36,
    });
    // Stops at the next range rather than running into it.
    expect(moveStart({ start: 18, end: 22 }, 30, 32)).toEqual({
      start: 30,
      end: 32,
    });
  });

  it("adds after the last range, then before the first, without touching either", () => {
    expect(nextRange([])).toEqual({ start: 18, end: 34 });
    expect(nextRange([{ start: 18, end: 24 }])).toEqual({ start: 26, end: 28 });
    expect(nextRange([{ start: 18, end: 45 }])).toEqual({ start: 47, end: 48 });
    expect(nextRange([{ start: 36, end: 48 }])).toEqual({ start: 32, end: 34 });
    expect(nextRange([{ start: 0, end: 48 }])).toBeUndefined();
  });

  it("falls back to a gap between ranges, then to the day's edges", () => {
    const morningAndEvening = [
      { start: 0, end: 16 },
      { start: 36, end: 48 },
    ];
    expect(nextRange(morningAndEvening)).toEqual({ start: 18, end: 20 });
    // A small gap still fits a half hour with a slot free on each side.
    expect(
      nextRange([
        { start: 0, end: 20 },
        { start: 23, end: 48 },
      ]),
    ).toEqual({ start: 21, end: 22 });
    expect(
      nextRange([
        { start: 0, end: 20 },
        { start: 22, end: 47 },
      ]),
    ).toBeUndefined();
    expect(nextRange([{ start: 1, end: 48 }])).toBeUndefined();
    expect(nextRange([{ start: 2, end: 47 }])).toEqual({ start: 0, end: 1 });
  });

  it("replaces the hours of each day copied to and leaves the rest", () => {
    const split = [
      { start: 0, end: 4 },
      { start: 40, end: 48 },
    ];
    const slots = setDayRanges(setDayRanges(EMPTY_AVAILABILITY, 0, split), 1, [
      { start: 18, end: 22 },
    ]);
    const copied = copyDay(slots, 0, [1, 6]);
    expect([0, 1, 2, 6].map((day) => getDayRanges(copied, day))).toEqual([
      split,
      split,
      [],
      split,
    ]);
  });
});
