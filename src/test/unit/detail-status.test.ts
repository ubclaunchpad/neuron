import { coveragePhase } from "@/components/coverage/detail-status";
import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import {
  attendanceMessage,
  shiftTiming,
} from "@/components/schedule/detail-status";

const start = Temporal.Instant.from("2026-05-19T17:00Z");
const end = start.add({ hours: 1 });
const at = (seconds: number) => shiftTiming(start, end, start.add({ seconds }));
describe("shift detail timing", () => {
  it.each([
    [-901, false, false],
    [-900, true, false],
    [0, true, false],
    [900, true, false],
    [901, true, true],
    [1800, true, true],
    [1801, false, true],
  ] as const)("at %i seconds from the start", (seconds, canCheckIn, late) => {
    expect(at(seconds)).toMatchObject({ canCheckIn, late });
  });
  it("closes check-in at the end of a short shift", () => {
    const finish = start.add({ minutes: 10 });
    const active = shiftTiming(start, finish, finish.subtract({ seconds: 1 }));
    expect(active.canCheckIn).toBe(true);
    expect(shiftTiming(start, finish, finish).canCheckIn).toBe(false);
    expect(
      attendanceMessage(start, shiftTiming(start, finish, finish), null, false)
        ?.heading,
    ).toBe("Missed shift");
  });
  it.each([
    [-1200, "Check-in at"],
    [-300, "Check-in until"],
    [950, "Check in by"],
  ] as const)("describes check-in at %i seconds", (seconds, label) => {
    expect(
      attendanceMessage(start, at(seconds), null, false)?.heading,
    ).toContain(label);
  });
  it.each([
    ["present", "Checked in"],
    ["excused", "Excused"],
    ["absent", "Missed shift"],
  ] as const)("shows %s attendance", (status, label) => {
    const attendance = {
      shiftId: "s",
      volunteerUserId: "v",
      status,
      checkedInAt: start,
    };
    expect(
      attendanceMessage(start, at(5), attendance, false)?.heading,
    ).toContain(label);
  });
  it("keeps distant shifts quiet unless coverage is pending", () => {
    expect(attendanceMessage(start, at(-86400), null, false)).toBeNull();
    expect(attendanceMessage(start, at(-86400), null, true)?.heading).toBe(
      "Coverage requested",
    );
  });
  it("keeps responsibility with the requester after an unfilled shift starts", () => {
    expect(attendanceMessage(start, at(300), null, true)?.heading).toBe(
      "Nobody took your shift",
    );
    expect(at(300).canCheckIn).toBe(true);
    expect(attendanceMessage(start, at(1801), null, true)?.heading).toBe(
      "Missed check-in",
    );
    expect(attendanceMessage(start, at(3600), null, true)?.heading).toBe(
      "Missed shift",
    );
  });
  it("retains late attendance after completion", () => {
    const result = attendanceMessage(
      start,
      at(3600),
      {
        shiftId: "s",
        volunteerUserId: "v",
        status: "late",
        checkedInAt: start.add({ minutes: 20 }),
      },
      false,
    );
    expect(result).toMatchObject({
      heading: "Shift complete",
      tone: "warning",
    });
    expect(result?.detail).toContain("Checked in late");
  });
});

describe("coverage request lifecycle", () => {
  it.each([false, true])(
    "derives checked-in requests independently of class start (%s)",
    (started) => {
      expect(coveragePhase("open", started, false, true, true)).toBe(
        "checked-in",
      );
      expect(coveragePhase("open", started, true, true, true)).toBe(
        "cancelled",
      );
      expect(coveragePhase("resolved", started, true, true, true)).toBe(
        "resolved",
      );
      expect(coveragePhase("withdrawn", started, true, true, true)).toBe(
        "withdrawn",
      );
    },
  );
  it("marks a resolved request without its replacement as not covered", () => {
    expect(coveragePhase("resolved", false, false, false)).toBe("missing");
  });
  it("explains early check-in and warns when an uncovered volunteer is late", () => {
    expect(attendanceMessage(start, at(-300), null, true)?.detail).toContain(
      "closes your request",
    );
    expect(attendanceMessage(start, at(950), null, true)?.tone).toBe("warning");
  });
  it.each([
    ["open", false, false, "open"],
    ["open", true, false, "expired"],
    ["open", true, true, "cancelled"],
    ["open", false, true, "cancelled"],
    ["resolved", true, true, "resolved"],
    ["withdrawn", true, true, "withdrawn"],
  ] as const)(
    "%s with started=%s and cancelled=%s becomes %s",
    (status, started, cancelled, expected) => {
      expect(coveragePhase(status, started, cancelled)).toBe(expected);
    },
  );
});
