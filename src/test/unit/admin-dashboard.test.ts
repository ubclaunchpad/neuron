import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import { GetShiftsInput } from "@/models/api/shift";
import {
  buildAttendanceAlerts,
  resolveLiveAlertStatus,
} from "@/models/attendance";
import { shiftTiming } from "@/models/check-in";
import { summarizeRosterAttendance } from "@/components/schedule/detail-status";
import { Role, UserStatus } from "@/models/interfaces";
import {
  type ListShiftWithRosterStatus,
  type Shift,
  type ShiftVolunteer,
} from "@/models/shift";
import { sortTodayShifts } from "@/components/dashboard/admin/utils";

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
    termPublished: true,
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
  status: UserStatus = UserStatus.active,
): ShiftVolunteer {
  return {
    id,
    name,
    lastName: "Tester",
    email: `${id}@example.org`,
    role: Role.volunteer,
    status,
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
    termPublished: true,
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
  it("sorts today's shifts as in-progress, upcoming, complete, then cancelled, breaking ties by start time", () => {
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
        id: "upcoming-later",
        startAt: base.add({ hours: 3 }),
        endAt: base.add({ hours: 4 }),
      }),
      makeListShift({
        id: "upcoming-sooner",
        startAt: base.add({ hours: 2 }),
        endAt: base.add({ hours: 3 }),
      }),
      makeListShift({
        id: "active",
        startAt: base,
        endAt: base.add({ hours: 1 }),
      }),
    ];

    expect(sortTodayShifts(shifts, now).map((s) => s.id)).toEqual([
      "active",
      "upcoming-sooner",
      "upcoming-later",
      "complete",
      "cancelled",
    ]);
  });

  it("builds and ranks attendance alerts while skipping deactivated, cancelled, unstarted, grace-period, present, and excused entries", () => {
    const now = base.add({ minutes: 35 });
    const shifts: Shift[] = [
      makeShiftModel({
        id: "finished-missed",
        startAt: base.subtract({ hours: 1 }),
        endAt: base,
        volunteers: [
          makeVolunteer("v-missed", "Mira", null),
          makeVolunteer("v-inactive", "Ian", null, UserStatus.inactive),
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
          makeVolunteer("v-absent", "Alex", {
            shiftId: "active-closed",
            volunteerUserId: "v-absent",
            status: "absent",
            checkedInAt: null,
          }),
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
      "active-closed:v-absent:missed-check-in",
      "active-closed:v-closed:missed-check-in",
      "active-overdue:v-overdue:overdue",
      "finished-missed:v-missed:missed-shift",
      "active-closed:v-late:late",
    ]);
    expect(alerts[0]).toMatchObject({ checkedInAt: null });
    expect(alerts[4]).toMatchObject({
      checkedInAt: base.add({ minutes: 18 }),
    });
  });

  it("enforces exact lateAfter, close, and endAt threshold boundaries", () => {
    const s = makeShiftModel({
      id: "boundary",
      startAt: base,
      endAt: base.add({ hours: 1 }),
      volunteers: [makeVolunteer("v1", "Sam", null)],
    });

    // Exactly 15m after start is still within the on-time window.
    expect(buildAttendanceAlerts([s], base.add({ minutes: 15 }))).toEqual([]);
    expect(
      buildAttendanceAlerts(
        [s],
        base.add({ minutes: 15, milliseconds: 1 }),
      ).map((a) => a.status),
    ).toEqual(["overdue"]);

    // Exactly 30m after start is still overdue; +1ms crosses into missed-check-in.
    expect(
      buildAttendanceAlerts([s], base.add({ minutes: 30 })).map(
        (a) => a.status,
      ),
    ).toEqual(["overdue"]);
    expect(
      buildAttendanceAlerts(
        [s],
        base.add({ minutes: 30, milliseconds: 1 }),
      ).map((a) => a.status),
    ).toEqual(["missed-check-in"]);

    // Exactly at endAt transitions to missed-shift.
    expect(
      buildAttendanceAlerts([s], base.add({ hours: 1 })).map((a) => a.status),
    ).toEqual(["missed-shift"]);
  });

  it("advances server alert status monotonically and never downgrades on lagging client clocks", () => {
    const end = base.add({ hours: 1 });
    const earlyTiming = shiftTiming(base, end, base.add({ minutes: 20 }));
    const closedTiming = shiftTiming(base, end, base.add({ minutes: 35 }));
    const finishedTiming = shiftTiming(base, end, end);

    // Advances forward when client clock crosses boundaries.
    expect(resolveLiveAlertStatus("overdue", closedTiming)).toBe(
      "missed-check-in",
    );
    expect(resolveLiveAlertStatus("overdue", finishedTiming)).toBe(
      "missed-shift",
    );
    expect(resolveLiveAlertStatus("missed-check-in", finishedTiming)).toBe(
      "missed-shift",
    );

    // Never downgrades if client clock lags behind server status.
    expect(resolveLiveAlertStatus("missed-shift", earlyTiming)).toBe(
      "missed-shift",
    );
    expect(resolveLiveAlertStatus("missed-check-in", earlyTiming)).toBe(
      "missed-check-in",
    );
    expect(resolveLiveAlertStatus("late", finishedTiming)).toBe("late");
  });

  it("agrees with summarizeRosterAttendance on missing and late counts for mixed active/inactive rosters", () => {
    const shift = makeShiftModel({
      id: "agreement",
      startAt: base,
      endAt: base.add({ hours: 1 }),
      volunteers: [
        makeVolunteer("v-missing", "Mia", null, UserStatus.active),
        makeVolunteer("v-inactive-null", "Ian", null, UserStatus.inactive),
        makeVolunteer(
          "v-inactive-absent",
          "Ira",
          {
            shiftId: "agreement",
            volunteerUserId: "v-inactive-absent",
            status: "absent",
            checkedInAt: null,
          },
          UserStatus.inactive,
        ),
        makeVolunteer(
          "v-inactive-late",
          "Ivy",
          {
            shiftId: "agreement",
            volunteerUserId: "v-inactive-late",
            status: "late",
            checkedInAt: base.add({ minutes: 20 }),
          },
          UserStatus.inactive,
        ),
      ],
    });

    const alerts = buildAttendanceAlerts([shift], base.add({ hours: 1 }));
    const summary = summarizeRosterAttendance(shift.volunteers);

    expect(alerts.filter((a) => a.status !== "late")).toHaveLength(
      summary.missingCount,
    );
    expect(alerts.filter((a) => a.status === "late")).toHaveLength(
      summary.lateCount,
    );
    expect(summary.missingCount).toBe(1);
    expect(summary.lateCount).toBe(1);
  });

  it("validates GetShiftsInput accepts either month cursor or day date", () => {
    expect(GetShiftsInput.safeParse({ cursor: "2026-12" }).success).toBe(true);
    expect(
      GetShiftsInput.safeParse({ date: "2026-12-23", publishedOnly: true })
        .success,
    ).toBe(true);
    expect(GetShiftsInput.safeParse({}).success).toBe(false);
    expect(
      GetShiftsInput.safeParse({ cursor: "2026-12", date: "2026-12-23" })
        .success,
    ).toBe(false);
  });
});
