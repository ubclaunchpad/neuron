import { describe, expect, it } from "vitest";
import { RRuleTemporal } from "rrule-temporal";
import { Temporal } from "@/lib/temporal";
import {
  assignmentAvailability,
  assignmentOccurrences,
  overlappingAssignment,
} from "@/lib/assignment-occurrences";
import { AVAILABILITY_SLOTS } from "@/constants";

const zone = "America/Vancouver";
const zoned = (date: string) =>
  Temporal.PlainDate.from(date).toZonedDateTime({
    timeZone: zone,
    plainTime: "10:15",
  });
const base = {
  rrule: new RRuleTemporal({
    freq: "WEEKLY",
    byDay: ["MO"],
    byHour: [10],
    byMinute: [15],
    tzid: zone,
    dtstart: zoned("1970-01-01"),
  }).toString(),
  durationMinutes: 45,
  effectiveStart: null,
  effectiveEnd: null,
  termStart: "2027-01-04",
  termEnd: "2027-01-31",
  blackouts: [],
  canceledDates: [],
};

describe("assignment occurrence validation", () => {
  it("applies effective dates, holidays, and cancellations", () => {
    const result = assignmentOccurrences({
      ...base,
      effectiveStart: "2027-01-05",
      blackouts: [{ startsOn: "2027-01-18", endsOn: "2027-01-18" }],
      canceledDates: ["2027-01-25"],
    });
    expect(result.map((occurrence) => occurrence.date)).toEqual(["2027-01-11"]);
  });
  it("does not invent a DTSTART occurrence for explicit dates", () => {
    const rrule = new RRuleTemporal({
      freq: "YEARLY",
      dtstart: zoned("1970-01-01"),
      tzid: zone,
      byHour: [10],
      byMinute: [15],
      count: 2,
      rDate: [zoned("2027-01-11"), zoned("2027-01-25")],
    }).toString();
    expect(
      assignmentOccurrences({ ...base, rrule }).map(
        (occurrence) => occurrence.date,
      ),
    ).toEqual(["2027-01-11", "2027-01-25"]);
  });
  it("uses real monthly dates and DST-adjusted instants", () => {
    const rrule = new RRuleTemporal({
      freq: "MONTHLY",
      byDay: ["MO"],
      bySetPos: [2],
      byHour: [10],
      byMinute: [15],
      tzid: zone,
      dtstart: zoned("1970-01-01"),
    }).toString();
    const result = assignmentOccurrences({
      ...base,
      rrule,
      termStart: "2027-03-01",
      termEnd: "2027-03-31",
    });
    expect(result.map((occurrence) => occurrence.date)).toEqual(["2027-03-08"]);
    expect(result[0]?.startAt.toString()).toBe(
      zoned("2027-03-08").toInstant().toString(),
    );
    const summer = assignmentOccurrences({
      ...base,
      termStart: "2027-03-15",
      termEnd: "2027-03-15",
    });
    expect(summer[0]?.startAt.toString()).toBe(
      zoned("2027-03-15").toInstant().toString(),
    );
  });
  it("requires every touched availability slot, including a partial first slot", () => {
    const occurrences = assignmentOccurrences(base);
    const bits = "0".repeat(AVAILABILITY_SLOTS).split("");
    bits[20] = "1";
    expect(assignmentAvailability(bits.join(""), occurrences)).toBe(
      "unavailable",
    );
    bits[21] = "1";
    expect(assignmentAvailability(bits.join(""), occurrences)).toBe(
      "available",
    );
    expect(assignmentAvailability(undefined, occurrences)).toBe("unknown");
  });
  it("checks instants across time zones and allows touching boundaries", () => {
    const [a] = assignmentOccurrences(base);
    const b = {
      date: "2027-01-04",
      startAt: a!.startAt.add({ minutes: 15 }),
      endAt: a!.endAt.add({ minutes: 15 }),
    };
    expect(overlappingAssignment(a!, b)).toBe(true);
    expect(overlappingAssignment(a!, { ...b, startAt: a!.endAt })).toBe(false);
  });
});
