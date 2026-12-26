import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import { getUpcomingSemester } from "@/utils/miscUtils";

describe("getUpcomingSemester", () => {
  it.each([
    ["2026-10-31", "Fall 2026"],
    ["2026-11-01", "Spring 2027"],
    ["2026-12-26", "Spring 2027"],
    ["2026-12-31", "Spring 2027"],
    ["2027-01-01", "Spring 2027"],
    ["2027-03-01", "Summer 2027"],
    ["2027-07-01", "Fall 2027"],
  ])("suggests a term name with its own year on %s", (today, expected) => {
    expect(getUpcomingSemester(Temporal.PlainDate.from(today))).toBe(expected);
  });
});
