import { afterEach, describe, expect, it, vi } from "vitest";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  buildRRuleFromScheduleRule,
  buildScheduleRuleFromRRule,
  expandScheduleOccurrences,
  planMeeting,
} from "@/server/services/entity/scheduleRule";
import {
  emptyImpact,
  planNewShifts,
} from "@/server/services/entity/scheduleChanges";

afterEach(() => vi.restoreAllMocks());

const time = { localStartTime: "19:00:00", tzid: NEURON_TIMEZONE };

describe("schedules in other time zones", () => {
  it.each([
    // 6 PM in Toronto on either side of its clock change.
    ["America/Toronto", ["2027-03-08T23:00:00Z", "2027-03-15T22:00:00Z"]],
    // 6 PM in Tokyo is 1 AM in Vancouver.
    ["Asia/Tokyo", ["2027-03-08T09:00:00Z", "2027-03-15T09:00:00Z"]],
    // The next day in UTC.
    ["Etc/GMT+12", ["2027-03-09T06:00:00Z", "2027-03-16T06:00:00Z"]],
  ])("keeps wall times and dates in %s once stored", (tzid, instants) => {
    const base = { localStartTime: "18:00:00", tzid };
    for (const rule of [
      { ...base, type: "weekly" as const, weekday: "MO" as const, interval: 1 },
      {
        ...base,
        type: "single" as const,
        extraDates: ["2027-03-08", "2027-03-15"],
      },
    ]) {
      const stored = buildScheduleRuleFromRRule(
        buildRRuleFromScheduleRule(rule).toString(),
      );
      expect(stored).toEqual(rule);
      expect(
        expandScheduleOccurrences(stored, "2027-03-08", "2027-03-15", []).map(
          (date) =>
            planMeeting(stored, date, 60).startAt.toInstant().toString(),
        ),
      ).toEqual(instants);
    }
  });
});

describe("clock changes", () => {
  const plan = (localStartTime: string, date: string, minutes = 60) => {
    const { startAt, endAt } = planMeeting(
      {
        type: "single",
        extraDates: [date],
        localStartTime,
        tzid: "America/Toronto",
      },
      Temporal.PlainDate.from(date),
      minutes,
    );
    return [startAt, endAt].map((at) => at.toInstant().toString());
  };

  // Toronto skips 2–3 AM on March 14, 2027 and repeats 1–2 AM on November 7.
  it.each([
    ["starts in the skipped hour", "02:30:00", "2027-03-14", "doesn't exist"],
    ["ends in the skipped hour", "01:30:00", "2027-03-14", "doesn't exist"],
    ["starts in the repeated hour", "01:30:00", "2027-11-07", "happens twice"],
    ["ends in the repeated hour", "00:30:00", "2027-11-07", "happens twice"],
  ])("refuses a meeting that %s", (_, time, date, reason) => {
    expect(() => plan(time, date)).toThrow(reason);
  });

  it("ends at the planned wall time when the clocks change partway", () => {
    expect(plan("00:30:00", "2027-03-14", 180)).toEqual([
      "2027-03-14T05:30:00Z",
      "2027-03-14T07:30:00Z",
    ]);
    expect(plan("10:00:00", "2027-03-14")).toEqual([
      "2027-03-14T14:00:00Z",
      "2027-03-14T15:00:00Z",
    ]);
  });

  it("doesn't silently drop the day a weekly class can't meet", () => {
    const dates = (blackouts: { startsOn: string; endsOn: string }[]) =>
      expandScheduleOccurrences(
        {
          type: "weekly",
          weekday: "SU",
          interval: 1,
          localStartTime: "02:30:00",
          tzid: "America/Toronto",
        },
        "2027-03-07",
        "2027-03-21",
        blackouts,
      ).map((date) => date.toString());
    expect(dates([])).toEqual(["2027-03-07", "2027-03-14", "2027-03-21"]);
    expect(dates([{ startsOn: "2027-03-14", endsOn: "2027-03-14" }])).toEqual([
      "2027-03-07",
      "2027-03-21",
    ]);
  });

  // Nuuk skips 11 PM to midnight on March 27, 2027. Moving the class forward
  // would put it on the 28th, past its last day.
  it.each([
    { type: "single" as const, extraDates: ["2027-03-27"] },
    { type: "weekly" as const, weekday: "SA" as const, interval: 1 },
  ])("never moves a skipped $type class to the next day", (pattern) => {
    const rule = {
      ...pattern,
      localStartTime: "23:00:00",
      tzid: "America/Nuuk",
    };
    const add = (holidays: { startsOn: string; endsOn: string }[]) =>
      planNewShifts(emptyImpact(), "Yoga", {
        rule,
        minutes: 45,
        from: "2027-03-27",
        through: "2027-03-27",
        holidays,
        excluded: new Set(),
      });
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.from("2027-01-01T00:00:00Z"),
    );
    expect(() => add([])).toThrow("March 27, 2027");
    expect(add([{ startsOn: "2027-03-27", endsOn: "2027-03-27" }])).toEqual([]);
  });

  it("previews the same times for a skipped shift as for a new one", () => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.from("2027-01-01T00:00:00Z"),
    );
    const preview = (excluded: string[]) => {
      const impact = emptyImpact();
      planNewShifts(impact, "Yoga", {
        rule: {
          type: "single",
          extraDates: ["2027-03-14"],
          localStartTime: "00:30:00",
          tzid: "America/Toronto",
        },
        minutes: 180,
        from: "2027-03-14",
        through: "2027-03-14",
        holidays: [],
        excluded: new Set(excluded),
      });
      return impact;
    };
    const { create } = preview([]);
    expect(create[0]).toContain("00:30–03:30");
    expect(preview(["2027-03-14"]).skipped).toEqual(create);
  });

  // Saved while Vancouver was expected to be on UTC-8 in January 2027.
  it.each([
    ["23:30:00", "20270126T073000Z"],
    ["10:00:00", "20270125T180000Z"],
    // The offset could also move the other way.
    ["00:30:00", "20270125T063000Z"],
  ])("keeps the planned day of an old %s date", (localStartTime, stored) => {
    const rrule = buildRRuleFromScheduleRule({
      type: "single",
      extraDates: ["2027-01-25"],
      localStartTime,
      tzid: NEURON_TIMEZONE,
    })
      .toString()
      .replace(/RDATE:.*/, `RDATE:${stored}`);
    expect(rrule).toContain(stored);
    expect(buildScheduleRuleFromRRule(rrule)).toMatchObject({
      extraDates: ["2027-01-25"],
      localStartTime,
    });
  });
});

describe("expandScheduleOccurrences", () => {
  it("keeps a sole explicit start date even on a one-day term", () => {
    const occurrences = expandScheduleOccurrences(
      { ...time, type: "single", extraDates: ["2027-01-04"] },
      "2027-01-04",
      "2027-01-04",
      [],
    );
    expect(occurrences.map((date) => date.toString())).toEqual(["2027-01-04"]);
  });

  it("uses only distinct explicit dates within the inclusive range, even across years", () => {
    const occurrences = expandScheduleOccurrences(
      {
        ...time,
        type: "single",
        extraDates: [
          "2029-04-30",
          "2027-01-03",
          "2027-01-04",
          "2027-01-04",
          "2028-04-15",
          "2029-05-01",
        ],
      },
      "2027-01-04",
      "2029-04-30",
      [{ startsOn: "2028-04-14", endsOn: "2028-04-16" }],
    );
    expect(occurrences.map((date) => date.toString())).toEqual([
      "2027-01-04",
      "2029-04-30",
    ]);
  });

  it("applies blackouts even to explicit start and end dates", () => {
    const occurrences = expandScheduleOccurrences(
      { ...time, type: "single", extraDates: ["2027-01-04", "2027-04-30"] },
      "2027-01-04",
      "2027-04-30",
      [
        { startsOn: "2027-01-03", endsOn: "2027-01-04" },
        { startsOn: "2027-04-30", endsOn: "2027-05-01" },
      ],
    );
    expect(occurrences).toEqual([]);
  });

  it("keeps weekly local times across a DST transition and skips holidays", () => {
    const rule = {
      ...time,
      type: "weekly" as const,
      weekday: "MO" as const,
      interval: 1,
    };
    const occurrences = expandScheduleOccurrences(
      rule,
      "2025-03-03",
      "2025-03-24",
      [{ startsOn: "2025-03-10", endsOn: "2025-03-10" }],
    );
    expect(
      occurrences.map((date) =>
        planMeeting(rule, date, 60).startAt.toInstant().toString(),
      ),
    ).toEqual([
      "2025-03-04T03:00:00Z",
      "2025-03-18T02:00:00Z",
      "2025-03-25T02:00:00Z",
    ]);
  });

  it("keeps monthly boundaries and excludes a holiday", () => {
    const occurrences = expandScheduleOccurrences(
      { ...time, type: "monthly", weekday: "MO", nth: 1 },
      "2027-01-04",
      "2027-04-05",
      [{ startsOn: "2027-02-01", endsOn: "2027-02-01" }],
    );
    expect(occurrences.map((date) => date.toString())).toEqual([
      "2027-01-04",
      "2027-03-01",
      "2027-04-05",
    ]);
  });
});
