import { describe, expect, it } from "vitest";
import {
  ScheduleEditSchema,
  datesFrom,
  scheduleEditSchemaFor,
} from "@/components/classes/edit/schedule-form/schema";

const schedule = {
  localStartTime: "09:00",
  localEndTime: "10:00",
  tzid: "America/Vancouver",
  volunteers: [],
  instructors: [],
  preferredVolunteerCount: 1,
  rule: {
    type: "weekly",
    weekday: "MO",
    interval: "1",
    nth: "",
    extraDates: [],
  },
};

describe("ScheduleEditSchema", () => {
  it.each([null, ""])(
    "treats a cleared custom date (%j) as unset",
    (cleared) => {
      const result = ScheduleEditSchema.safeParse({
        ...schedule,
        effectiveStart: cleared,
        effectiveEnd: "2026-12-12",
      });

      expect(result.success).toBe(true);
      expect(result.data?.effectiveStart).toBeUndefined();
      expect(result.data?.effectiveEnd).toBe("2026-12-12");
    },
  );

  it.each([
    ["09:00", "09:00"],
    ["10:00", "09:00"],
  ])("rejects an end time of %s–%s", (localStartTime, localEndTime) => {
    const result = ScheduleEditSchema.safeParse({
      ...schedule,
      localStartTime,
      localEndTime,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join("."))).toEqual([
      "localEndTime",
    ]);
  });

  it("keeps a schedule added partway through a term out of the past", () => {
    const term = { start: "2026-01-05", end: "2026-04-30" };
    expect(datesFrom("2026-01-04", term)).toEqual(term);
    const schema = scheduleEditSchemaFor(datesFrom("2026-03-10", term));
    const issues = (dates: object) =>
      schema
        .safeParse({ ...schedule, ...dates })
        .error?.issues.map((i) => i.path.join("."));
    expect(issues({})).toBeUndefined();
    expect(issues({ effectiveStart: "2026-03-10" })).toBeUndefined();
    expect(issues({ effectiveStart: "2026-03-09" })).toEqual([
      "effectiveStart",
    ]);
    expect(issues({ effectiveEnd: "2026-03-09" })).toEqual(["effectiveEnd"]);
  });
  it.each([
    ["an end before its start", "2026-03-10", "2026-03-01", "effectiveEnd"],
    ["an end before the term starts", undefined, "2025-12-01", "effectiveEnd"],
    ["a start after the term ends", "2026-05-01", undefined, "effectiveStart"],
  ])(
    "rejects %s once merged with the term's dates",
    (_case, effectiveStart, effectiveEnd, path) => {
      const result = scheduleEditSchemaFor({
        start: "2026-01-05",
        end: "2026-04-30",
      }).safeParse({ ...schedule, effectiveStart, effectiveEnd });

      expect(result.error?.issues.map((i) => i.path.join("."))).toEqual([path]);
    },
  );
});
