import { describe, expect, it } from "vitest";
import {
  buildAssignmentSchedules,
  createAssignmentPreview,
} from "@/components/schedule/assignments/assignment-preview-data";
import {
  conflictingShift,
  initialAssignments,
  scheduleShifts,
  volunteerAvailability,
} from "@/components/schedule/assignments/prototype-data";

type SourceClass = Parameters<typeof buildAssignmentSchedules>[0][number];
const schedule = (
  id: string,
  rule: SourceClass["schedules"][number]["rule"],
): SourceClass["schedules"][number] => ({
  id,
  rule,
  localStartTime: "10:15:00",
  localEndTime: "11:00:00",
  tzid: "America/Vancouver",
  effectiveStart: undefined,
  effectiveEnd: undefined,
  preferredVolunteerCount: 2,
  instructors: [],
  volunteers: [],
});
const cls = (schedules: SourceClass["schedules"]): SourceClass => ({
  id: "real-class",
  name: "Functional Strength",
  category: "Online Exercise",
  location: undefined,
  locationType: undefined,
  schedules,
});

describe("assignment schedule preview", () => {
  it("keeps real schedule identity, local time, and staffing targets", () => {
    const result = buildAssignmentSchedules([
      cls([
        schedule("monday", {
          type: "weekly",
          weekday: "MO",
          interval: 1,
          localStartTime: "10:15:00",
        }),
        schedule("thursday", {
          type: "weekly",
          weekday: "TH",
          interval: 2,
          localStartTime: "10:15:00",
        }),
      ]),
    ]);
    expect(
      result.map(
        ({ id, classId, day, hour, minute, duration, preferredCount }) => ({
          id,
          classId,
          day,
          hour,
          minute,
          duration,
          preferredCount,
        }),
      ),
    ).toEqual([
      {
        id: "monday",
        classId: "real-class",
        day: 1,
        hour: 10,
        minute: 15,
        duration: 45,
        preferredCount: 2,
      },
      {
        id: "thursday",
        classId: "real-class",
        day: 4,
        hour: 10,
        minute: 15,
        duration: 45,
        preferredCount: 2,
      },
    ]);
    expect(result[1]?.recurrenceLabel).toContain("Every other week");
  });

  it("includes monthly and dated schedules, projecting each distinct weekday once", () => {
    const result = buildAssignmentSchedules([
      cls([
        schedule("monthly", {
          type: "monthly",
          weekday: "SA",
          nth: 2,
          localStartTime: "10:15:00",
        }),
        schedule("dated", {
          type: "single",
          extraDates: ["2026-02-01", "2026-02-02", "2026-02-08"],
          localStartTime: "10:15:00",
        }),
      ]),
    ]);
    expect(result.map(({ id, day }) => ({ id, day }))).toEqual([
      { id: "dated-0", day: 0 },
      { id: "dated-1", day: 1 },
      { id: "monthly", day: 6 },
    ]);
    expect(result[0]?.recurrenceLabel).toContain("Feb");
    expect(result[0]?.scheduleId).toBe("dated");
    expect(result[1]?.scheduleId).toBe("dated");
    expect(result[2]?.recurrenceLabel).toContain("Monthly");
  });

  it("seeds only fake volunteers without unavailable or overlapping assignments", () => {
    const schedules = buildAssignmentSchedules([
      cls(
        Array.from({ length: 6 }, (_, index) =>
          schedule(`schedule-${index}`, {
            type: "weekly",
            weekday: "MO",
            interval: 1,
            localStartTime: "10:15:00",
          }),
        ),
      ),
    ]);
    const preview = createAssignmentPreview(schedules);
    const assignments = initialAssignments(preview.schedules);
    const shifts = scheduleShifts(preview.schedules);
    expect(Object.values(assignments).flat().length).toBeGreaterThan(0);
    for (const shift of shifts) {
      for (const id of assignments[shift.scheduleId] ?? []) {
        const volunteer = preview.volunteers.find(
          (person) => person.id === id,
        )!;
        expect(volunteerAvailability(volunteer, shift)).toBe("available");
        expect(
          conflictingShift(id, shift, shifts, assignments),
        ).toBeUndefined();
      }
    }
    expect(
      preview.volunteers.some((person) =>
        person.preferredClassIds.includes("real-class"),
      ),
    ).toBe(true);
    expect(createAssignmentPreview(schedules)).toEqual(preview);
  });
});
