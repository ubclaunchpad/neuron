import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import { Role, UserStatus } from "@/models/interfaces";
import {
  buildAttendanceAlerts,
  type ListShiftWithRosterStatus,
  type Shift,
  type ShiftVolunteer,
} from "@/models/shift";
import {
  formatElapsed,
  shiftPriority,
} from "@/components/dashboard/admin-dashboard-utils";

const base = Temporal.Instant.from("2026-12-22T18:00:00Z");

function makeListShift(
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

function makeVolunteer(
  id: string,
  name: string,
  attendance?: ShiftVolunteer["attendance"],
): ShiftVolunteer {
  return {
    id,
    name,
    lastName: "Tester",
    email: `${id}@example.org`,
    role: Role.volunteer,
    status: UserStatus.active,
    emailVerified: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    image: undefined,
    preferredName: undefined,
    bio: undefined,
    pronouns: undefined,
    phoneNumber: undefined,
    city: undefined,
    province: undefined,
    availability: "0",
    preferredTimeCommitmentHours: undefined,
    attendance,
  };
}

function makeShiftModel(
  overrides: Partial<Shift> & {
    id: string;
    startAt: Temporal.Instant;
    endAt: Temporal.Instant;
  },
): Shift {
  return {
    date: "2026-12-22",
    canceled: false,
    status: "scheduled",
    class: {
      id: `course-${overrides.id}`,
      name: "Test Class",
      termId: "term-1",
      image: null,
      description: null,
      location: null,
      locationType: null,
      category: "Exercise",
      subcategory: null,
    },
    instructors: [],
    volunteers: [],
    coverageRequests: [],
    ...overrides,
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
      makeListShift({
        id: "cancelled",
        startAt: base.add({ hours: 1 }),
        endAt: base.add({ hours: 2 }),
        canceled: true,
      }),
      makeListShift({
        id: "complete",
        startAt: base.subtract({ hours: 2 }),
        endAt: base.subtract({ hours: 1 }),
      }),
      makeListShift({
        id: "upcoming",
        startAt: base.add({ hours: 2 }),
        endAt: base.add({ hours: 3 }),
      }),
      makeListShift({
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
    const now = base.add({ minutes: 35 });
    const shifts: Shift[] = [
      makeShiftModel({
        id: "finished-missed",
        startAt: base.subtract({ hours: 1 }),
        endAt: base,
        volunteers: [
          makeVolunteer("v-missed", "Mira", null),
          makeVolunteer("v-present", "Priya", {
            shiftId: "finished-missed",
            volunteerUserId: "v-present",
            status: "present",
            checkedInAt: base.subtract({ hours: 1 }),
          }),
          makeVolunteer("v-excused", "Eli", {
            shiftId: "finished-missed",
            volunteerUserId: "v-excused",
            status: "excused",
            checkedInAt: null,
          }),
        ],
      }),
      makeShiftModel({
        id: "active-closed",
        startAt: base,
        endAt: base.add({ hours: 1 }),
        volunteers: [
          makeVolunteer("v-closed", "Chloe", null),
          makeVolunteer("v-late", "Liam", {
            shiftId: "active-closed",
            volunteerUserId: "v-late",
            status: "late",
            checkedInAt: base.add({ minutes: 18 }),
          }),
        ],
      }),
      makeShiftModel({
        id: "active-overdue",
        startAt: base.add({ minutes: 15 }),
        endAt: base.add({ hours: 1, minutes: 15 }),
        volunteers: [makeVolunteer("v-overdue", "Owen", null)],
      }),
      makeShiftModel({
        id: "within-grace",
        startAt: base.add({ minutes: 25 }),
        endAt: base.add({ hours: 1, minutes: 25 }),
        volunteers: [makeVolunteer("v-grace", "Grace", null)],
      }),
      makeShiftModel({
        id: "cancelled",
        startAt: base,
        endAt: base.add({ hours: 1 }),
        canceled: true,
        volunteers: [makeVolunteer("v-cancelled", "Caleb", null)],
      }),
      makeShiftModel({
        id: "upcoming",
        startAt: base.add({ hours: 2 }),
        endAt: base.add({ hours: 3 }),
        volunteers: [makeVolunteer("v-upcoming", "Uma", null)],
      }),
    ];

    const alerts = buildAttendanceAlerts(shifts, now);
    expect(
      alerts.map((a) => `${a.shiftId}:${a.volunteer.id}:${a.status}`),
    ).toEqual([
      "active-closed:v-closed:missed-check-in",
      "active-overdue:v-overdue:overdue",
      "finished-missed:v-missed:missed-shift",
      "active-closed:v-late:late",
    ]);
    expect(alerts[0]).toMatchObject({ kind: "missing", checkedInAt: null });
    expect(alerts[3]).toMatchObject({
      kind: "late",
      checkedInAt: base.add({ minutes: 18 }),
    });
  });
});
