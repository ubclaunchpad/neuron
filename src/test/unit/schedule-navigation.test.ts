import { describe, expect, it } from "vitest";
import {
  closestScheduleDay,
  getScheduleDateRange,
  parseScheduleDate,
  scheduleScrollTime,
} from "@/lib/schedule-navigation";
import {
  currentScheduleWindow,
  getWeekDayCount,
  getWindowStart,
  resizeScheduleWindow,
  selectWindowDate,
  type ScheduleWindow,
  type ScheduleWindowState,
} from "@/lib/schedule-window";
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
  const timeZone = "America/Vancouver";
  it.each([
    ["2026-12-04", "day", false, "2026-12-04", "2026-12-05"],
    ["2026-12-02", "week", false, "2026-12-02", "2026-12-09"],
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

  it("fetches only the days a narrow week shows", () => {
    const range = getScheduleDateRange(
      Temporal.PlainDate.from("2026-12-30"),
      "week",
      { dayCount: 3, timeZone },
    );
    expect(
      range.end
        .add({ milliseconds: 1 })
        .toZonedDateTimeISO(timeZone)
        .toPlainDate()
        .toString(),
    ).toBe("2027-01-02");
  });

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

describe("week window", () => {
  const day = (value: string) => Temporal.PlainDate.from(value);
  // 2026-12-24 is a Thursday; its week starts on Sunday the 20th.
  const thursday = day("2026-12-24");

  const pinned = (start: string, focus = start): ScheduleWindow => ({
    date: day(start),
    start: day(start),
    focus: day(focus),
    home: null,
  });
  /** First visible day after the calendar passes through each day count. */
  const startAfter = (
    date: Temporal.PlainDate,
    window: ScheduleWindow | null,
    dayCounts: number[],
  ) => {
    const state = dayCounts.reduce<ScheduleWindowState>(
      (prev, dayCount) => resizeScheduleWindow(prev, date, dayCount),
      { dayCount: null, window },
    );
    return getWindowStart(state.window!, state.dayCount!).toString();
  };

  it.each([
    [1300, 7],
    [980, 7],
    [979, 5],
    [699, 3],
    [419, 2],
    [307, 2],
    [120, 2],
  ])("fits a %ipx grid with %i days", (width, expected) => {
    expect(getWeekDayCount(width)).toBe(expected);
  });

  it.each([
    [7, "2026-12-20"],
    [5, "2026-12-24"],
    [3, "2026-12-24"],
  ])("first loads %i days from %s", (dayCount, expected) => {
    expect(startAfter(thursday, null, [dayCount])).toBe(expected);
  });

  it("keeps the first day when removing columns leaves the focus visible", () => {
    const window = { ...pinned("2026-12-23", "2026-12-24") };
    expect(startAfter(window.date, window, [7, 5, 3])).toBe("2026-12-23");
  });

  it("moves just far enough to keep the focused shift visible", () => {
    const window = pinned("2026-12-20", "2026-12-25");
    expect(startAfter(window.date, window, [7, 5, 3])).toBe("2026-12-23");
  });

  it("restores the original week when the columns return", () => {
    expect(startAfter(thursday, null, [7, 5, 3, 5, 7])).toBe("2026-12-20");
    const slid = pinned("2026-12-23", "2026-12-28");
    expect(startAfter(slid.date, slid, [7, 3, 7])).toBe("2026-12-23");
  });

  it("keeps a slid position when more columns first become available", () => {
    const slid = pinned("2026-12-23");
    expect(startAfter(slid.date, slid, [3, 7])).toBe("2026-12-23");
  });

  it("keeps the focused shift visible when the default week would leave it", () => {
    const window = { ...pinned("2026-12-24", "2026-12-27"), start: null };
    expect(startAfter(thursday, window, [4, 7])).toBe("2026-12-21");
  });

  it("forgets a window's focus once another date is selected", () => {
    const state: ScheduleWindowState = {
      dayCount: 4,
      window: pinned("2026-12-23", "2026-12-25"),
    };
    expect(selectWindowDate(state, day("2026-12-23"))).toBe(state);
    const returned = selectWindowDate(
      selectWindowDate(state, day("2026-12-25")),
      day("2026-12-23"),
    );
    expect(
      currentScheduleWindow(returned, day("2026-12-23")).focus.toString(),
    ).toBe("2026-12-23");
  });

  it("drops a window that belongs to another date", () => {
    const stale = pinned("2026-12-23");
    expect(startAfter(day("2026-12-31"), stale, [7])).toBe("2026-12-27");
  });
});
