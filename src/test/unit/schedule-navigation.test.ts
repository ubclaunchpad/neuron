import { describe, expect, it } from "vitest";
import {
  closestScheduleDay,
  getDisplayedSchedulePeriod,
  getScheduleDateRange,
  parseScheduleDate,
  scheduleScrollTime,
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

describe("schedule range before the calendar mounts", () => {
  it.each([
    ["list", "day", false, "month"],
    ["calendar", "week", true, "day"],
    ["calendar", "week", false, "week"],
    ["calendar", "month", true, "month"],
  ] as const)(
    "shows a %s %s layout (narrow: %s) as a %s",
    (layout, period, isNarrow, expected) => {
      expect(getDisplayedSchedulePeriod(layout, period, isNarrow)).toBe(
        expected,
      );
    },
  );

  const timeZone = "America/Vancouver";
  it.each([
    ["2026-12-04", "day", false, "2026-12-04", "2026-12-05"],
    ["2026-12-01", "week", false, "2026-11-29", "2026-12-06"],
    ["2026-12-04", "month", false, "2026-12-01", "2027-01-01"],
    ["2026-12-04", "month", true, "2026-11-29", "2027-01-03"],
    ["2026-02-04", "month", true, "2026-02-01", "2026-03-01"],
  ] as const)(
    "fetches the visible %s %s range (month grid: %s)",
    (date, period, monthGrid, start, end) => {
      const range = getScheduleDateRange(
        Temporal.PlainDate.from(date),
        period,
        {
          monthGrid,
          timeZone,
        },
      );
      expect(
        range.start.equals(
          Temporal.PlainDate.from(start).toZonedDateTime(timeZone).toInstant(),
        ),
      ).toBe(true);
      expect(
        range.end
          .add({ milliseconds: 1 })
          .equals(
            Temporal.PlainDate.from(end).toZonedDateTime(timeZone).toInstant(),
          ),
      ).toBe(true);
    },
  );

  it("uses local midnight boundaries across the spring DST transition", () => {
    const range = getScheduleDateRange(
      Temporal.PlainDate.from("2026-03-08"),
      "day",
      { timeZone },
    );
    expect(
      range.start.until(range.end.add({ milliseconds: 1 })).total("hours"),
    ).toBe(23);
  });
});

describe("initial time grid position", () => {
  it.each([
    ["11:00:00", "09:00:00"],
    ["09:30:00", "07:30:00"],
    ["01:30:00", "00:00:00"],
    ["00:00:00", "00:00:00"],
  ])(
    "positions two hours before %s without wrapping into yesterday",
    (start, expected) => {
      expect(scheduleScrollTime(Temporal.PlainTime.from(start))).toBe(expected);
    },
  );
});
