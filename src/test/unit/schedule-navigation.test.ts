import { describe, expect, it } from "vitest";
import {
  closestScheduleDay,
  getScheduleDateRange,
  parseScheduleDate,
  scheduleScrollTime,
  shouldFollowShiftDate,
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
import {
  createSnap,
  createWheelAxis,
  createWheelMomentum,
  getTouchAxis,
  getTouchSpeed,
  getTouchTarget,
  getWheelTarget,
} from "@/lib/day-drag";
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

describe("following the open shift's date", () => {
  const vancouver = "America/Vancouver";
  const tokyo = "Asia/Tokyo";
  const may19 = Temporal.PlainDate.from("2026-05-19");
  const june15 = Temporal.PlainDate.from("2026-06-15");
  // May 19 at 18:00 in Vancouver, and already May 20 in Tokyo.
  const shift = {
    id: "shift",
    startAt: Temporal.Instant.from("2026-05-20T01:00:00Z"),
  };
  const follows = (
    options: Partial<Parameters<typeof shouldFollowShiftDate>[0]>,
  ) =>
    shouldFollowShiftDate({
      shift,
      selection: null,
      timeZone: vancouver,
      focusDate: june15,
      moveId: 0,
      hasExplicitDate: true,
      ...options,
    });

  const settledOn = (focusDate: Temporal.PlainDate, hasExplicitDate = false) =>
    ({
      id: "shift",
      state: "settled",
      timeZone: vancouver,
      focusDate,
      hasExplicitDate,
    }) as const;
  const requestedOn = (focusDate: Temporal.PlainDate, id: string) =>
    ({ id, state: "requested", focusDate, moveId: 0 }) as const;

  it("keeps the date in a link that also has a shift", () => {
    expect(follows({})).toBe(false);
  });

  it("follows an undated link, once", () => {
    expect(follows({ hasExplicitDate: false })).toBe(true);
    const selection = settledOn(may19);
    expect(
      follows({ hasExplicitDate: false, selection, focusDate: may19 }),
    ).toBe(false);
  });

  it("follows an undated link to the shift that is already open", () => {
    const selection = settledOn(june15, true);
    expect(follows({ hasExplicitDate: false, selection })).toBe(true);
    expect(follows({ hasExplicitDate: true, selection })).toBe(false);
  });

  it("follows an undated link opened from a week that had no date", () => {
    const selection = settledOn(may19);
    expect(follows({ hasExplicitDate: false, selection })).toBe(true);
    expect(
      follows({ hasExplicitDate: false, selection, focusDate: may19 }),
    ).toBe(false);
  });

  it("follows the shift to its day in a new time zone", () => {
    const selection = settledOn(may19);
    expect(follows({ selection, timeZone: tokyo })).toBe(true);
  });

  it("ignores another name for the same time zone", () => {
    const selection = settledOn(may19);
    expect(follows({ selection, timeZone: "Canada/Pacific" })).toBe(false);
  });

  it("keeps a date chosen since when the time zone changes", () => {
    const selection = settledOn(june15);
    expect(follows({ selection, timeZone: tokyo })).toBe(false);
  });

  it("keeps today, which the link leaves out, when the time zone changes", () => {
    const selection = settledOn(june15);
    expect(
      follows({ selection, timeZone: tokyo, hasExplicitDate: false }),
    ).toBe(false);
  });

  it("follows Previous and Next unless the calendar moves before they load", () => {
    const selection = requestedOn(june15, "shift");
    expect(follows({ selection })).toBe(true);
    expect(follows({ selection, focusDate: may19 })).toBe(false);
    // Today, a drag, or stepping there and back can end on the same day.
    expect(follows({ selection, moveId: 1 })).toBe(false);
  });

  it("does not carry a selection over to a different link", () => {
    const selection = requestedOn(june15, "another");
    expect(follows({ selection })).toBe(false);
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
      { dayCount: 4, timeZone },
    );
    expect(
      range.end
        .add({ milliseconds: 1 })
        .toZonedDateTimeISO(timeZone)
        .toPlainDate()
        .toString(),
    ).toBe("2027-01-03");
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

  // Vancouver no longer changes its clocks, but a viewer's zone still can.
  it("fetches a whole day when only the viewer's clocks change", () => {
    const hoursIn = (zone: string) => {
      const range = getScheduleDateRange(
        Temporal.PlainDate.from("2027-11-07"),
        "day",
        { timeZone: zone },
      );
      return range.start
        .until(range.end.add({ milliseconds: 1 }))
        .total("hours");
    };
    expect(hoursIn("America/Toronto")).toBe(25);
    expect(hoursIn("America/Vancouver")).toBe(24);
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
    [840, 7],
    [839, 4],
    [480, 4],
    [479, 2],
    [307, 2],
    [120, 2],
  ])("fits a %ipx grid with %i days", (width, expected) => {
    expect(getWeekDayCount(width)).toBe(expected);
  });

  it.each([
    [7, "2026-12-20"],
    [4, "2026-12-24"],
    [2, "2026-12-24"],
  ])("first loads %i days from %s", (dayCount, expected) => {
    expect(startAfter(thursday, null, [dayCount])).toBe(expected);
  });

  it("keeps the first day when removing columns leaves the focus visible", () => {
    const window = { ...pinned("2026-12-23", "2026-12-24") };
    expect(startAfter(window.date, window, [7, 4, 2])).toBe("2026-12-23");
  });

  it("moves just far enough to keep the focused shift visible", () => {
    const window = pinned("2026-12-20", "2026-12-25");
    expect(startAfter(window.date, window, [7, 4, 2])).toBe("2026-12-24");
  });

  it("restores the original week when the columns return", () => {
    expect(startAfter(thursday, null, [7, 4, 2, 4, 7])).toBe("2026-12-20");
    const slid = pinned("2026-12-23", "2026-12-28");
    expect(startAfter(slid.date, slid, [7, 2, 7])).toBe("2026-12-23");
  });

  it("keeps a slid position when more columns first become available", () => {
    const slid = pinned("2026-12-23");
    expect(startAfter(slid.date, slid, [2, 7])).toBe("2026-12-23");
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

describe("dragging days", () => {
  const dayWidth = 150;

  it.each([
    [60, 0, 0],
    [90, 0, 1],
    [-90, 0, -1],
    [380, 0, 3],
  ])("snaps a %ipx slow drag to the closest day", (distance, speed, day) => {
    expect(getTouchTarget(distance, speed, dayWidth)).toBe(day);
  });

  it("moves to the next day on a short flick", () => {
    expect(getTouchTarget(20, 0.5, dayWidth)).toBe(1);
    expect(getTouchTarget(-20, -0.5, dayWidth)).toBe(-1);
  });

  it("goes back when the drag is flicked the other way", () => {
    expect(getTouchTarget(120, -0.5, dayWidth)).toBe(0);
  });

  it("limits the speed of flicks reported in one movement", () => {
    expect(getTouchSpeed(40, 100)).toBe(0.4);
    expect(getTouchSpeed(24, 0)).toBe(1.5);
    expect(getTouchSpeed(-200, 1)).toBe(-3);
  });

  it("carries a fast flick over several days", () => {
    expect(getTouchTarget(100, 3, dayWidth)).toBe(4);
  });

  it.each([
    [30, 0, 150, 0],
    [50, 0, 150, 1],
    [-50, 0, 150, -1],
    [200, 0, 150, 1],
    [120, 0, 1300, 1],
    [60, 0, 1300, 0],
    // Momentum carries the days on, and never back.
    [200, 0.5, 150, 2],
    [310, 0.2, 150, 3],
    [-200, -0.5, 150, -2],
    [100, -0.4, 150, 0],
    // Too close to stop at smoothly.
    [290, 0.8, 150, 3],
  ])(
    "snaps a %ipx trackpad swipe at %fpx/ms over %ipx days by %i",
    (px, speed, width, day) => {
      // Adding zero turns -0 into 0, which toBe tells apart.
      expect(getWheelTarget(px, speed, width) + 0).toBe(day);
    },
  );

  it("waits for a clear direction before moving", () => {
    expect(getTouchAxis(5, 4)).toBeNull();
    expect(getTouchAxis(12, 4)).toBe("x");
    expect(getTouchAxis(8, -12)).toBe("y");
  });

  it("decides a trackpad's direction from a few events together", () => {
    const getAxis = createWheelAxis();
    expect(getAxis(1, 0).axis).toBeNull();
    expect(getAxis(0, 3).axis).toBeNull();
    expect(getAxis(0, 3).axis).toBeNull();
    expect(getAxis(0, 3).axis).toBe("y");
  });

  it("keeps a trackpad's direction until the other clearly takes over", () => {
    const getAxis = createWheelAxis();
    getAxis(10, 0);
    // A diagonal swipe that leans a little the other way stays sideways.
    for (let i = 0; i < 10; i++) expect(getAxis(3, 4).axis).toBe("x");
    expect(getAxis(0, 6).axis).toBe("x");
    expect(getAxis(0, 10)).toEqual({ axis: "y", isSwitch: true });
  });

  describe("trackpad momentum", () => {
    const coasting = (deltas: number[], interval = 16) => {
      const track = createWheelMomentum();
      return deltas.map(
        (deltaX, i) => track({ deltaX, time: i * interval }).isCoasting,
      );
    };
    /** Deltas that fade like macOS momentum. */
    const fade = (from: number, count: number, interval = 16) =>
      Array.from(
        { length: count },
        (_, i) => from * Math.exp((-i * interval) / 325),
      );
    /** How far the fingers moved while the calendar ignored them. */
    const ignored = (deltas: number[], result: boolean[]) =>
      deltas.reduce((sum, delta, i) => (result[i] ? sum + delta : sum), 0);

    it("takes over once after the peak and ignores the rest", () => {
      const result = coasting([2, 10, 30, 40, ...fade(40, 60)]);
      const start = result.indexOf(true);
      expect(start).toBeGreaterThan(4);
      expect(result.slice(start).every(Boolean)).toBe(true);
    });

    it("takes over momentum reported in whole pixels until it ends", () => {
      const result = coasting(
        [2, 5, 15, 20, ...fade(20, 120, 8).map(Math.round)],
        8,
      );
      const start = result.indexOf(true);
      expect(start).toBeGreaterThan(4);
      expect(result.slice(start).every(Boolean)).toBe(true);
    });

    it("soon follows fingers again once they slow down but keep moving", () => {
      const deltas = [10, 30, 30, 30, ...Array.from({ length: 40 }, () => 8)];
      const result = coasting(deltas);
      expect(ignored(deltas, result)).toBeLessThanOrEqual(48);
      expect(result.slice(12).some(Boolean)).toBe(false);
    });

    it("follows fingers that ease off to a steady speed", () => {
      const deltas = [
        ...[2, 4, 6, 8, 10, 12, 14, 16],
        ...[13, 10, 8, 6, 4, 3],
        ...Array.from({ length: 40 }, () => 3),
      ];
      const result = coasting(deltas, 8);
      expect(ignored(deltas, result)).toBeLessThan(50);
      expect(result.slice(-25).some(Boolean)).toBe(false);
    });

    it("follows a second swipe made while coasting", () => {
      const result = coasting([10, 30, 40, ...fade(40, 40), 20, 40, 50, 50]);
      expect(result.at(-5)).toBe(true);
      expect(result.at(-1)).toBe(false);
    });

    it("follows a swipe back made while coasting", () => {
      const result = coasting([
        10,
        30,
        40,
        ...fade(40, 24),
        -5,
        -4,
        -4,
        -4,
        -4,
      ]);
      expect(result.at(-6)).toBe(true);
      expect(result.slice(-5)).toEqual([false, false, false, false, false]);
    });

    it("follows a slow swipe back after the events pause", () => {
      const track = createWheelMomentum();
      const events: [number, number][] = [
        [40, 0],
        [40, 16],
        [40, 32],
        [0, 100],
        [0, 116],
        [-2, 132],
        [-2, 148],
      ];
      const result = events.map(
        ([deltaX, time]) => track({ deltaX, time }).isCoasting,
      );
      expect(result.slice(-2)).toEqual([false, false]);
    });

    it("follows fingers that turn back before lifting", () => {
      const result = coasting([20, 20, 20, 20, 20, 20, 20, -10, -10, -10]);
      expect(result.some(Boolean)).toBe(false);
    });

    it("measures speed across a pause rather than keeping the old speed", () => {
      const track = createWheelMomentum();
      track({ deltaX: 40, time: 0 });
      track({ deltaX: 40, time: 16 });
      expect(track({ deltaX: 40, time: 32 }).speed).toBeCloseTo(2.5);
      expect(track({ deltaX: 7, time: 102 }).speed).toBeCloseTo(0.1);
    });

    it("limits the speed of events reported moments apart", () => {
      const track = createWheelMomentum();
      track({ deltaX: 5, time: 0 });
      expect(track({ deltaX: 60, time: 1 }).speed).toBeLessThanOrEqual(4);
    });
  });

  it.each([
    [40, 150, 0.8],
    [0, 300, 1],
    [0, -150, -0.6],
  ])(
    "eases from %ipx to %ipx at %fpx/ms, only slowing down",
    (from, to, speed) => {
      const snap = createSnap(from, to, speed);
      const positions = Array.from(
        { length: 200 },
        (_, i) => snap(i * 8).position,
      );
      const speeds = positions
        .slice(1)
        .map(
          (position, i) => ((position - positions[i]!) / 8) * Math.sign(speed),
        );
      expect(speeds[0]).toBeCloseTo(Math.abs(speed), 1);
      speeds.slice(1).forEach((next, i) => {
        expect(next).toBeLessThanOrEqual(speeds[i]! + 0.001);
        expect(next).toBeGreaterThan(-0.01);
      });
      expect(snap(1600).isDone).toBe(true);
    },
  );

  it("slows days released too close to their day instead of passing it", () => {
    const snap = createSnap(980, 990, 3);
    for (let elapsed = 0; elapsed < 1600; elapsed += 4) {
      expect(snap(elapsed).position).toBeLessThanOrEqual(990);
    }
    expect(snap(1600).isDone).toBe(true);
  });

  it("snaps from rest without bouncing past the day", () => {
    const snap = createSnap(80, 0, 0);
    for (let elapsed = 0; elapsed < 1000; elapsed += 8) {
      expect(snap(elapsed).position).toBeGreaterThanOrEqual(0);
    }
    expect(snap(1000).isDone).toBe(true);
  });
});
