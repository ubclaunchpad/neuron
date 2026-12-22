import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import type { ListShiftWithRosterStatus } from "@/models/shift";
import {
  buildAttendanceAlerts,
  formatElapsed,
  shiftPriority,
} from "@/components/dashboard/admin-dashboard-utils";

const base = Temporal.Instant.from("2026-12-22T18:00:00Z");

function makeShift(
  overrides: Partial<ListShiftWithRosterStatus> & {
    id: string;
    startAt: Temporal.Instant;
    endAt: Temporal.Instant;
  },
): ListShiftWithRosterStatus {
  return {
    date: "2026-12-22",
    canceled: false,
    status: "scheduled",
    className: "Test Class",
    classDescription: null,
    attendance: [],
    coverageRequests: [],
    ...overrides,
  };
}

function volunteer(id: string) {
  return {
    id,
    name: id,
    lastName: "Tester",
    email: `${id}@example.org`,
    image: undefined,
  };
}

describe("admin dashboard helpers", () => {
  it("formats elapsed durations across minutes and hours", () => {
    expect(formatElapsed(-5)).toBe("0m");
    expect(formatElapsed(20)).toBe("20m");
    expect(formatElapsed(60)).toBe("1h");
    expect(formatElapsed(135)).toBe("2h 15m");
  });

  it("orders today's shifts as in-progress, upcoming, complete, then cancelled", () => {
    const now = base.add({ minutes: 30 });
    const shifts = [
      makeShift({
        id: "cancelled",
        startAt: base.add({ hours: 1 }),
        endAt: base.add({ hours: 2 }),
        canceled: true,
      }),
      makeShift({
        id: "complete",
        startAt: base.subtract({ hours: 2 }),
        endAt: base.subtract({ hours: 1 }),
      }),
      makeShift({
        id: "upcoming",
        startAt: base.add({ hours: 2 }),
        endAt: base.add({ hours: 3 }),
      }),
      makeShift({
        id: "active",
        startAt: base,
        endAt: base.add({ hours: 1 }),
      }),
    ];

    const sorted = [...shifts].sort(
      (a, b) => shiftPriority(a, now) - shiftPriority(b, now),
    );
    expect(sorted.map((s) => s.id)).toEqual([
      "active",
      "upcoming",
      "complete",
      "cancelled",
    ]);
  });

  it("builds and ranks attendance alerts while skipping cancelled, unstarted, grace-period, present, and excused entries", () => {
    const now = base.add({ minutes: 20 });
    const shifts: ListShiftWithRosterStatus[] = [
      makeShift({
        id: "finished-missed",
        startAt: base.subtract({ hours: 1 }),
        endAt: base,
        attendance: [
          { volunteer: volunteer("v-missed"), attendance: null },
          {
            volunteer: volunteer("v-present"),
            attendance: {
              shiftId: "finished-missed",
              volunteerUserId: "v-present",
              status: "present",
              checkedInAt: base.subtract({ hours: 1 }),
            },
          },
          {
            volunteer: volunteer("v-excused"),
            attendance: {
              shiftId: "finished-missed",
              volunteerUserId: "v-excused",
              status: "excused",
              checkedInAt: null,
            },
          },
        ],
      }),
      makeShift({
        id: "active-mixed",
        startAt: base,
        endAt: base.add({ hours: 1 }),
        attendance: [
          { volunteer: volunteer("v-active-missing"), attendance: null },
          {
            volunteer: volunteer("v-late"),
            attendance: {
              shiftId: "active-mixed",
              volunteerUserId: "v-late",
              status: "late",
              checkedInAt: base.add({ minutes: 18 }),
            },
          },
        ],
      }),
      makeShift({
        id: "within-grace",
        startAt: base.add({ minutes: 10 }),
        endAt: base.add({ hours: 1, minutes: 10 }),
        attendance: [{ volunteer: volunteer("v-grace"), attendance: null }],
      }),
      makeShift({
        id: "cancelled",
        startAt: base,
        endAt: base.add({ hours: 1 }),
        canceled: true,
        attendance: [{ volunteer: volunteer("v-cancelled"), attendance: null }],
      }),
      makeShift({
        id: "upcoming",
        startAt: base.add({ hours: 2 }),
        endAt: base.add({ hours: 3 }),
        attendance: [{ volunteer: volunteer("v-upcoming"), attendance: null }],
      }),
    ];

    const alerts = buildAttendanceAlerts(shifts, now);
    expect(
      alerts.map((a) => `${a.shift.id}:${a.volunteer.id}:${a.kind}`),
    ).toEqual([
      "active-mixed:v-active-missing:missing",
      "finished-missed:v-missed:missing",
      "active-mixed:v-late:late",
    ]);
    expect(alerts[0]).toMatchObject({
      elapsedMinutes: 20,
      finished: false,
      closed: false,
    });
    expect(alerts[1]).toMatchObject({
      finished: true,
      endedMinutesAgo: 20,
    });
    expect(alerts[2]).toMatchObject({
      lateMinutes: 18,
    });
  });
});
