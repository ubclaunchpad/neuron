import { describe, expect, it } from "vitest";
import {
  awayTimeZoneAbbreviation,
  DATE_LOCALE,
  formatDate,
  formatDateRange,
  formatDateTime,
  formatDayHeading,
  formatDuration,
  formatElapsed,
  formatMonthDay,
  formatMonthYear,
  formatRelativeTime,
  formatShortDate,
  formatTime,
  formatTimeRange,
  formatWeekday,
  formatWeekdayDate,
} from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";

describe("shared en-CA date formatting helpers", () => {
  it("standardizes on en-CA", () => {
    expect(DATE_LOCALE).toBe("en-CA");
  });

  it("formats Temporal.Instant, Date, and Temporal.PlainDate consistently", () => {
    const start = Temporal.Instant.from("2026-09-05T17:30:00Z");
    const end = Temporal.Instant.from("2026-09-05T19:00:00Z");
    const asDate = new Date(start.epochMilliseconds);
    const pd = Temporal.PlainDate.from("2026-09-05");

    expect(formatTime(start, { timeZone: "UTC" })).toBe("5:30 p.m.");
    expect(formatTime(asDate, { timeZone: "UTC" })).toBe("5:30 p.m.");
    expect(formatTime(start, { timeZone: "America/Vancouver" })).toBe(
      "10:30 a.m.",
    );

    expect(formatTimeRange(start, end, { timeZone: "UTC" })).toBe(
      "5:30 p.m. – 7:00 p.m.",
    );
    expect(formatDate(start, { timeZone: "UTC" })).toBe("September 5, 2026");
    expect(formatDate(asDate, { timeZone: "UTC" })).toBe("September 5, 2026");
    expect(formatDate(pd)).toBe("September 5, 2026");

    expect(formatShortDate(start, { timeZone: "UTC" })).toBe("Sep 5, 2026");
    expect(formatShortDate(pd)).toBe("Sep 5, 2026");

    expect(formatMonthDay(start, { timeZone: "UTC" })).toBe("Sep 5");
    expect(formatMonthDay(pd)).toBe("Sep 5");

    expect(formatWeekdayDate(start, { timeZone: "UTC" })).toBe(
      "Saturday, September 5",
    );
    expect(formatWeekdayDate(pd)).toBe("Saturday, September 5");

    expect(formatDateTime(start, { timeZone: "UTC" })).toBe("Sep 5, 5:30 p.m.");
    expect(formatMonthYear(start, { timeZone: "UTC" })).toBe("September 2026");
    expect(formatMonthYear(pd)).toBe("September 2026");

    expect(formatWeekday(start, "short", { timeZone: "UTC" })).toBe("Sat");
    expect(formatWeekday(start, "long", { timeZone: "UTC" })).toBe("Saturday");
    expect(formatWeekday(asDate, "short", { timeZone: "UTC" })).toBe("Sat");
    expect(formatWeekday(pd, "short")).toBe("Sat");
  });

  it("formats day headings with or without month", () => {
    const pd = Temporal.PlainDate.from("2026-09-05");
    expect(formatDayHeading(pd, { showMonth: true })).toBe("Sat, Sep 5");
    expect(formatDayHeading(pd)).toBe("Sat 5");
  });

  it("formats single-day and multi-day date ranges", () => {
    const from = Temporal.PlainDate.from("2026-09-05");
    const same = Temporal.PlainDate.from("2026-09-05");
    const to = Temporal.PlainDate.from("2026-09-20");

    expect(formatDateRange(from, same)).toBe("September 5, 2026");
    expect(formatDateRange(from, to)).toBe(
      "September 5, 2026 – September 20, 2026",
    );
  });

  it("formats durations cleanly across minute and hour boundaries", () => {
    const start = Temporal.Instant.from("2026-09-05T10:00:00Z");

    expect(formatDuration(start, start)).toBe("0 mins");
    expect(formatDuration(start, start.add({ minutes: 1 }))).toBe("1 min");
    expect(formatDuration(start, start.add({ minutes: 45 }))).toBe("45 mins");
    expect(formatDuration(start, start.add({ hours: 1 }))).toBe("1 hour");
    expect(formatDuration(start, start.add({ hours: 2 }))).toBe("2 hours");
    expect(formatDuration(start, start.add({ hours: 1, minutes: 30 }))).toBe(
      "1 hr 30 min",
    );
  });

  it("formats compact elapsed durations across minute and hour boundaries", () => {
    const start = Temporal.Instant.from("2026-09-05T10:00:00Z");

    expect(formatElapsed(start, start.subtract({ minutes: 5 }))).toBe("0m");
    expect(formatElapsed(start, start.add({ minutes: 20 }))).toBe("20m");
    expect(formatElapsed(start, start.add({ hours: 1 }))).toBe("1h");
    expect(formatElapsed(start, start.add({ hours: 2, minutes: 15 }))).toBe(
      "2h 15m",
    );
  });

  it("formats relative times and falls back to short date after 7 days", () => {
    const now = Temporal.Instant.from("2026-09-15T12:00:00Z");

    expect(
      formatRelativeTime(now.subtract({ seconds: 30 }), now, {
        timeZone: "UTC",
      }),
    ).toBe("just now");
    expect(
      formatRelativeTime(now.subtract({ minutes: 5 }), now, {
        timeZone: "UTC",
      }),
    ).toBe("5m ago");
    expect(
      formatRelativeTime(now.subtract({ hours: 2 }), now, {
        timeZone: "UTC",
      }),
    ).toBe("2h ago");
    expect(
      formatRelativeTime(now.subtract({ hours: 72 }), now, {
        timeZone: "UTC",
      }),
    ).toBe("3d ago");
    expect(
      formatRelativeTime(now.subtract({ hours: 168 }), now, {
        timeZone: "UTC",
      }),
    ).toBe("Sep 8, 2026");
  });
});

describe("awayTimeZoneAbbreviation", () => {
  // Summer, so Vancouver and Los Angeles are on daylight time.
  const summer = Temporal.Instant.from("2026-07-15T19:00:00Z");

  it.each(["America/Vancouver", "Canada/Pacific"])(
    "names no zone in the scheduling zone, %s",
    (timeZone) => {
      expect(awayTimeZoneAbbreviation(summer, { timeZone })).toBeNull();
    },
  );

  it.each([
    ["Asia/Tokyo", "GMT+9"],
    ["America/Toronto", "EDT"],
    // Same offset as Vancouver, but its own zone.
    ["America/Los_Angeles", "PDT"],
  ])("abbreviates %s as %s", (timeZone, expected) => {
    expect(awayTimeZoneAbbreviation(summer, { timeZone })).toBe(expected);
  });

  it("follows the zone's clock change at that instant", () => {
    const winter = Temporal.Instant.from("2026-01-15T19:00:00Z");
    expect(
      awayTimeZoneAbbreviation(winter, { timeZone: "America/Toronto" }),
    ).toBe("EST");
  });
});
