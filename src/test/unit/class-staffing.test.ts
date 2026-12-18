import { describe, expect, it } from "vitest";
import {
  classMatches,
  shiftMatches,
  staffingState,
  summarizeClassStaffing,
  volunteersNeeded,
  type ShiftFilters,
} from "@/lib/class-staffing";

const shift = (
  id: string,
  scheduleId: string,
  overrides: Partial<Parameters<typeof shiftMatches>[0]> = {},
) => ({
  id,
  classId: "class-1",
  scheduleId,
  name: "Chair Yoga",
  instructor: "Ana Ruiz",
  location: "Online",
  preferredCount: 2,
  ...overrides,
});
const noFilters: ShiftFilters = {
  search: "",
  staffing: [],
  instructors: [],
  locations: [],
};

describe("class staffing helpers", () => {
  it("reports remaining demand and staffing state", () => {
    const s = shift("a", "sched-a");
    expect(volunteersNeeded(s, { "sched-a": ["v1"] })).toBe(1);
    expect(staffingState(s, {})).toBe("needs");
    expect(staffingState(s, { "sched-a": ["v1", "v2", "v3"] })).toBe("staffed");
    expect(volunteersNeeded(s, { "sched-a": ["v1", "v2", "v3"] })).toBe(0);
  });

  it("combines search, instructor, location and staffing filters", () => {
    const s = shift("a", "sched-a");
    const assignments = { "sched-a": ["v1"] };
    expect(shiftMatches(s, noFilters, assignments)).toBe(true);
    expect(shiftMatches(s, { ...noFilters, search: " yoga " }, null)).toBe(
      true,
    );
    expect(shiftMatches(s, { ...noFilters, search: "swim" }, null)).toBe(false);
    expect(
      shiftMatches(s, { ...noFilters, instructors: ["Someone Else"] }, null),
    ).toBe(false);
    expect(shiftMatches(s, { ...noFilters, locations: ["Online"] }, null)).toBe(
      true,
    );
    expect(
      shiftMatches(s, { ...noFilters, staffing: ["staffed"] }, assignments),
    ).toBe(false);
    expect(
      shiftMatches(s, { ...noFilters, staffing: ["needs"] }, assignments),
    ).toBe(true);
  });

  it("ignores the staffing filter when the user cannot manage volunteers", () => {
    expect(
      shiftMatches(
        shift("a", "sched-a"),
        { ...noFilters, staffing: ["staffed"] },
        null,
      ),
    ).toBe(true);
  });

  it("matches a class if any shift matches, and schedule-less classes by name", () => {
    const shifts = [
      shift("a", "sched-a"),
      shift("b", "sched-b", { location: "Room 2" }),
    ];
    const filters = { ...noFilters, locations: ["Room 2"] };
    expect(classMatches({ name: "Chair Yoga" }, shifts, filters, null)).toBe(
      true,
    );
    expect(
      classMatches({ name: "Chair Yoga" }, [shifts[0]!], filters, null),
    ).toBe(false);
    expect(
      classMatches(
        { name: "Empty" },
        [],
        { ...noFilters, search: "emp" },
        null,
      ),
    ).toBe(true);
    expect(classMatches({ name: "Empty" }, [], filters, null)).toBe(false);
  });

  it("counts a schedule's weekday projections once per class", () => {
    const shifts = [
      shift("a-1", "sched-a"),
      shift("a-3", "sched-a"),
      shift("b", "sched-b", { preferredCount: 1 }),
    ];
    const summary = summarizeClassStaffing(shifts, {
      "sched-a": ["v1"],
      "sched-b": [],
    }).get("class-1");
    expect(summary).toEqual({
      needed: 2,
      firstNeedShiftId: "a-1",
      firstShiftId: "a-1",
    });
  });
});
