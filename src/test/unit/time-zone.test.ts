import { describe, expect, it } from "vitest";
import type { CalendarApi } from "@fullcalendar/react";
import {
  filterTimeZones,
  listTimeZones,
} from "@/components/time-zone-combobox";
import { toPlainDate, toPlainTime } from "@/components/fullcalendar/utils";
import { groupByDay } from "@/lib/group-by-day";
import {
  fixedOffsetTimeZone,
  isSameTimeZone,
  isTimeZone,
  parseUtcOffset,
  resolveTimeZone,
  timeZoneLabel,
  timeZoneSuffix,
} from "@/lib/time-zone";

describe("time zone names", () => {
  it.each(["America/Vancouver", "Asia/Kolkata", "UTC"])(
    "accepts %s",
    (value) => {
      expect(isTimeZone(value)).toBe(true);
    },
  );

  // A fixed offset would be wrong for half the year.
  it.each(["-07:00", "+0530", "PST", "Mars/Olympus", "", null, undefined, 7])(
    "rejects %s",
    (value) => {
      expect(isTimeZone(value)).toBe(false);
    },
  );

  // Temporal reads the zone out of these. Nothing else can use them as one.
  it.each(["T12:00[Asia/Tokyo]", "T12:00Z", "T12Z", "T1200+09"])(
    "rejects %s, a time with a zone",
    (value) => {
      expect(isTimeZone(value)).toBe(false);
      expect(resolveTimeZone(value)).toBe("America/Vancouver");
    },
  );

  it("falls back to the scheduling zone", () => {
    expect(resolveTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(resolveTimeZone(null)).toBe("America/Vancouver");
    expect(resolveTimeZone("Canada/Pacific")).toBe("America/Vancouver");
    expect(resolveTimeZone("Canada/Eastern")).toBe("America/Toronto");
    expect(resolveTimeZone("Mars/Olympus")).toBe("America/Vancouver");
  });

  it.each([
    ["America/Vancouver", "Vancouver time"],
    ["America/Argentina/Buenos_Aires", "Buenos Aires time"],
    ["UTC", "UTC"],
    ["Etc/GMT+12", "UTC−12"],
    ["Etc/GMT-14", "UTC+14"],
    ["Asia/Calcutta", "Kolkata time"],
  ])("labels %s as %s", (timeZone, label) => {
    expect(timeZoneLabel(timeZone)).toBe(label);
  });

  it("adds a suffix only outside the scheduling zone", () => {
    expect(timeZoneSuffix("America/Vancouver")).toBe("");
    expect(timeZoneSuffix("Canada/Pacific")).toBe("");
    expect(timeZoneSuffix("America/Toronto")).toBe(" (Toronto time)");
  });

  it.each([
    ["Canada/Pacific", "America/Vancouver", true],
    ["Asia/Kolkata", "Asia/Calcutta", true],
    // The same time today, but Los Angeles still changes its clocks.
    ["America/Los_Angeles", "America/Vancouver", false],
    ["Mars/Olympus", "America/Vancouver", false],
  ])("compares %s with %s", (a, b, same) => {
    expect(isSameTimeZone(a, b)).toBe(same);
  });
});

describe("UTC offsets", () => {
  it.each([
    ["UTC+9", "+09:00"],
    ["gmt -5", "-05:00"],
    ["+0530", "+05:30"],
    ["-3:30", "-03:30"],
    ["UTC−12", "-12:00"],
    ["UTC", "+00:00"],
    ["-0", "+00:00"],
  ])("reads %s as %s", (text, offset) => {
    expect(parseUtcOffset(text)).toBe(offset);
  });

  it.each(["", "9", "UTC+", "+5:75", "Tokyo"])("ignores %j", (text) => {
    expect(parseUtcOffset(text)).toBeNull();
  });

  it.each([
    [-12, "-12:00"],
    [0, "+00:00"],
    [14, "+14:00"],
  ])("has a named zone for %i hours", (hours, offset) => {
    const timeZone = fixedOffsetTimeZone(hours);
    expect(isTimeZone(timeZone)).toBe(true);
    expect(
      Temporal.Instant.from("2027-01-01T00:00:00Z").toZonedDateTimeISO(timeZone)
        .offset,
    ).toBe(offset);
  });
});

describe("time zone picker search", () => {
  const options = listTimeZones();
  const search = (text: string) =>
    options
      .filter(
        ({ timeZone, keywords }) =>
          filterTimeZones(timeZone, text, keywords) > 0,
      )
      .map(({ timeZone }) => timeZone);

  it("finds the cities at an offset and nothing else", () => {
    expect(search("UTC+9")).toContain("Asia/Tokyo");
    expect(search("+9")).toEqual(search("GMT+09:00"));
    expect(search("+15")).toEqual([]);
  });

  it("offers the offset itself only where no city has it", () => {
    expect(search("UTC-12")).toEqual(["Etc/GMT+12"]);
    expect(
      options.filter(({ timeZone }) => timeZone.startsWith("Etc/")),
    ).toHaveLength(1);
  });

  it("lists UTC, which someone's computer can be set to", () => {
    expect(options.filter(({ timeZone }) => timeZone === "UTC")).toHaveLength(
      1,
    );
  });

  it.each([
    ["Calgary", "America/Edmonton"],
    ["Charlottetown", "America/Halifax"],
    ["Fredericton", "America/Halifax"],
    ["Ottawa", "America/Toronto"],
    ["montreal", "America/Toronto"],
    ["Quebec City", "America/Toronto"],
    ["Saskatoon", "America/Regina"],
    ["Kelowna", "America/Vancouver"],
    ["Victoria", "America/Vancouver"],
    ["Seattle", "America/Los_Angeles"],
    ["Portland", "America/Los_Angeles"],
    ["San Francisco", "America/Los_Angeles"],
    ["Las Vegas", "America/Los_Angeles"],
    ["Dallas", "America/Chicago"],
    ["Houston", "America/Chicago"],
    ["Boston", "America/New_York"],
    ["Washington", "America/New_York"],
  ])("finds %s first under %s", (city, expected) => {
    const [best] = options
      .map(({ timeZone, keywords }) => ({
        timeZone,
        score: filterTimeZones(timeZone, city, keywords),
      }))
      .sort((a, b) => b.score - a.score);
    expect(best?.timeZone).toBe(expected);
  });

  it("ranks UTC above the cities that share its offset", () => {
    expect(filterTimeZones("UTC", "UTC", ["UTC", "UTC+00:00"])).toBeGreaterThan(
      filterTimeZones("Africa/Accra", "UTC", ["Accra", "UTC+00:00"]),
    );
  });

  it("still finds cities and zone names", () => {
    expect(search("Vancouver")).toContain("America/Vancouver");
    expect(search("Eastern time")).toContain("America/Toronto");
  });

  it.each(["Kolkata", "Kathmandu", "Kyiv", "Ho Chi Minh", "Yangon"])(
    "lists %s under its current name",
    (city) => {
      expect(options.map((option) => option.city)).toContain(city);
    },
  );
});

describe("calendar dates", () => {
  it.each(["2026-12-26T20:15:30Z", "2026-12-26T20:15:30+09:00"])(
    "reads the local date and time from %s",
    (iso) => {
      const calendar = { formatIso: () => iso } as unknown as CalendarApi;
      expect(toPlainDate(calendar, new Date()).toString()).toBe("2026-12-26");
      expect(toPlainTime(calendar, new Date()).toString()).toBe("20:15:30");
    },
  );
});

describe("grouping by day", () => {
  it("puts a shift under the day it starts on in the display zone", () => {
    // 6 PM on January 31 in Vancouver.
    const startAt = Temporal.Instant.from("2027-02-01T01:00:00Z");
    const dayIn = (timeZone: string) =>
      groupByDay([{ startAt }], (item) => item.startAt, timeZone).map((group) =>
        group.date.toString(),
      );

    expect(dayIn("America/Vancouver")).toEqual(["2027-01-31"]);
    expect(dayIn("Asia/Tokyo")).toEqual(["2027-02-01"]);
  });

  it("keeps the order of days and items", () => {
    const items = [
      "2027-01-25T18:00:00Z",
      "2027-01-25T20:00:00Z",
      "2027-01-26T18:00:00Z",
    ].map((value) => Temporal.Instant.from(value));

    expect(
      groupByDay(items, (item) => item, "America/Vancouver").map((group) => [
        group.date.toString(),
        group.items.length,
      ]),
    ).toEqual([
      ["2027-01-25", 2],
      ["2027-01-26", 1],
    ]);
  });
});
