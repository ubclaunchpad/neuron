import { describe, expect, it } from "vitest";
import { getDashboardShiftRange } from "@/components/dashboard/shift-range";
import { getScheduleDateRange } from "@/lib/schedule-navigation";
import {
  offsetShiftMonth,
  shiftMonthsInRange,
  shiftMonthWindow,
} from "@/lib/shift-months";
import { Temporal } from "@/lib/temporal";

const local = (dateTime: string) =>
  Temporal.PlainDateTime.from(dateTime)
    .toZonedDateTime("America/Vancouver")
    .toInstant();

const covers = (cursor: string, instant: Temporal.Instant) => {
  const { start, endExclusive } = shiftMonthWindow(cursor);
  return (
    Temporal.Instant.compare(instant, start) >= 0 &&
    Temporal.Instant.compare(instant, endExclusive) < 0
  );
};

describe("shift month cursors", () => {
  it.each([
    // Past dates only: winter offsets after October 2026 depend on the tzdata version.
    ["2025-12", "2025-12-01T08:00:00Z", "2026-01-01T08:00:00Z"],
    ["2025-07", "2025-07-01T07:00:00Z", "2025-08-01T07:00:00Z"],
    ["2025-03", "2025-03-01T08:00:00Z", "2025-04-01T07:00:00Z"],
    ["2025-11", "2025-11-01T07:00:00Z", "2025-12-01T08:00:00Z"],
  ])("resolves %s to Vancouver month bounds", (cursor, start, endExclusive) => {
    const window = shiftMonthWindow(cursor);
    expect(window.start.toString()).toBe(start);
    expect(window.endExclusive.toString()).toBe(endExclusive);
  });

  it("covers an evening shift on the last day with that month's cursor", () => {
    const start = local("2026-12-31T17:00");
    expect(shiftMonthsInRange(start, start)).toEqual(["2026-12"]);
    expect(covers("2026-12", start)).toBe(true);
    expect(covers("2027-01", start)).toBe(false);
  });

  it.each([
    ["America/Vancouver", ["2026-12"]],
    ["UTC", ["2026-11", "2026-12"]],
    ["Asia/Tokyo", ["2026-11", "2026-12"]],
    ["America/Toronto", ["2026-11", "2026-12"]],
    ["Pacific/Honolulu", ["2026-12", "2027-01"]],
  ])("covers both ends of a month displayed in %s", (timeZone, expected) => {
    const { start, end } = getScheduleDateRange(
      Temporal.PlainDate.from("2026-12-04"),
      "month",
      { timeZone },
    );
    const months = shiftMonthsInRange(start, end);
    expect(months).toEqual(expected);
    expect(covers(months[0]!, start)).toBe(true);
    expect(covers(months.at(-1)!, end)).toBe(true);
  });

  it("lists every month across a year boundary", () => {
    expect(
      shiftMonthsInRange(local("2026-11-29T00:00"), local("2027-01-02T23:59")),
    ).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(offsetShiftMonth("2026-12", 1)).toBe("2027-01");
    expect(offsetShiftMonth("2027-01", -1)).toBe("2026-12");
  });
});

describe("dashboard shift range", () => {
  it.each([
    ["2026-12-15T12:00", "2026-12-14", "2027-01-01", ["2026-12"]],
    ["2026-12-30T12:00", "2026-12-29", "2027-01-01", ["2026-12"]],
    ["2026-12-31T22:00", "2026-12-30", "2027-02-01", ["2026-12", "2027-01"]],
    ["2027-01-01T00:10", "2026-12-31", "2027-02-01", ["2026-12", "2027-01"]],
    ["2027-01-02T00:10", "2027-01-01", "2027-02-01", ["2027-01"]],
  ])("at %s runs from %s until %s", (now, start, endExclusive, months) => {
    const range = getDashboardShiftRange(local(now));
    expect(range.start.equals(local(`${start}T00:00`))).toBe(true);
    expect(
      range.end.add({ milliseconds: 1 }).equals(local(`${endExclusive}T00:00`)),
    ).toBe(true);
    expect(shiftMonthsInRange(range.start, range.end)).toEqual(months);
  });
});
