import { describe, expect, it } from "vitest";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  buildRRuleFromScheduleRule,
  buildScheduleRuleFromRRule,
  expandScheduleOccurrences,
} from "@/server/services/entity/scheduleRule";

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
          (dt) => dt.toInstant().toString(),
        ),
      ).toEqual(instants);
    }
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
    expect(occurrences.map((dt) => dt.toPlainDateTime().toString())).toEqual([
      "2027-01-04T19:00:00",
    ]);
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
    expect(occurrences.map((dt) => dt.toPlainDate().toString())).toEqual([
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
    const occurrences = expandScheduleOccurrences(
      { ...time, type: "weekly", weekday: "MO", interval: 1 },
      "2025-03-03",
      "2025-03-24",
      [{ startsOn: "2025-03-10", endsOn: "2025-03-10" }],
    );
    expect(occurrences.map((dt) => dt.toInstant().toString())).toEqual([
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
    expect(occurrences.map((dt) => dt.toPlainDate().toString())).toEqual([
      "2027-01-04",
      "2027-03-01",
      "2027-04-05",
    ]);
  });
});
