import { describe, expect, it } from "vitest";
import {
  dayOrInstantToJSDate,
  jsDateToIsoDate,
} from "@/lib/temporal-conversions";

describe("dayOrInstantToJSDate", () => {
  it.each([
    ["2027-02-01", "Asia/Tokyo", "2027-02-01"],
    ["2027-02-01", "America/Vancouver", "2027-02-01"],
    // Midnight on February 1 in Tokyo.
    ["2027-01-31T15:00:00Z", "Asia/Tokyo", "2027-02-01"],
    ["2027-01-31T15:00:00Z", "America/Vancouver", "2027-01-31"],
  ])("reads %s in %s as %s", (raw, timeZone, expected) => {
    expect(jsDateToIsoDate(dayOrInstantToJSDate(raw, timeZone))).toBe(expected);
  });

  it.each([undefined, "", "not-a-date", "2027-13-01"])("ignores %s", (raw) =>
    expect(dayOrInstantToJSDate(raw, "Asia/Tokyo")).toBeUndefined(),
  );
});
