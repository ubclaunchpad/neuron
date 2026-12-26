import { afterEach, describe, expect, it, vi } from "vitest";

import {
  formatCompressedDateList,
  formatScheduleRecurrence,
  formatTimeRange,
} from "@/lib/schedule-fmt";

describe("schedule date formatting", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps date-only values on the same calendar day west of UTC", () => {
    vi.stubEnv("TZ", "America/Vancouver");

    expect(formatCompressedDateList(["2026-09-21", "2026-10-05"])).toBe(
      "Sep 21, Oct 5",
    );
    expect(
      formatScheduleRecurrence(
        { type: "single", extraDates: ["2026-09-21"] },
        { style: "short" },
      ),
    ).toBe("Sep 21");
  });

  it("tells monthly schedules on the same weekday apart", () => {
    const label = (nth: number) =>
      formatScheduleRecurrence(
        { type: "monthly", weekday: "MO", nth },
        { style: "short" },
      );
    expect([label(1), label(3)]).toEqual([
      "1st Monday monthly",
      "3rd Monday monthly",
    ]);
  });
});

describe("formatTimeRange", () => {
  it("formats a zero-length range from time strings without throwing", () => {
    expect(formatTimeRange("09:00", "09:00")).toBe("9:00 AM");
    expect(formatTimeRange("09:00", "09:00:00")).toBe("9:00 AM");
  });
});
