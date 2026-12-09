import { describe, expect, it } from "vitest";
import {
  closestScheduleDay,
  parseScheduleDate,
} from "@/lib/schedule-navigation";
import { Temporal } from "@/lib/temporal";

describe("schedule date navigation", () => {
  it("parses a leap day as a plain date without a timezone conversion", () => {
    expect(parseScheduleDate("2028-02-29")?.toString()).toBe("2028-02-29");
  });

  it.each([
    "2027-02-29",
    "2026-13-01",
    "2026-12-32",
    "2026-1-01",
    "2026-12-09T00:00:00Z",
    "",
  ])("rejects invalid date query %s", (value) =>
    expect(parseScheduleDate(value)).toBeNull(),
  );

  it.each([
    ["2026-12-11", ["2026-12-11", "2026-12-14"], "2026-12-11"],
    ["2026-12-12", ["2026-12-11", "2026-12-14"], "2026-12-11"],
    ["2026-12-13", ["2026-12-11", "2026-12-14"], "2026-12-14"],
    ["2026-12-12", ["2026-12-13", "2026-12-11"], "2026-12-13"],
    ["2026-12-01", ["2026-12-11", "2026-12-14"], "2026-12-11"],
    ["2026-12-31", ["2026-12-11", "2026-12-14"], "2026-12-14"],
    ["2028-02-29", ["2028-02-28", "2028-03-01"], "2028-03-01"],
  ])(
    "scrolls from %s to the nearest available day",
    (selected, dates, expected) => {
      expect(
        closestScheduleDay(
          dates.map((date) => Temporal.PlainDate.from(date)),
          Temporal.PlainDate.from(selected),
        )?.toString(),
      ).toBe(expected);
    },
  );

  it("has no scroll target for an empty month", () => {
    expect(
      closestScheduleDay([], Temporal.PlainDate.from("2026-12-09")),
    ).toBeNull();
  });
});
