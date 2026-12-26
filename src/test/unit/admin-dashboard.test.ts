import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import { groupCoverageItemsByDay } from "@/components/coverage/list/utils";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { GetShiftsInput } from "@/models/api/shift";
import {
  buildAttendanceAlerts,
  resolveLiveAlertStatus,
} from "@/models/attendance";
import { shiftTiming } from "@/models/check-in";
import { summarizeRosterAttendance } from "@/components/schedule/detail-status";
import { Role, UserStatus } from "@/models/interfaces";
import { getSingleShiftWithPersonalContext } from "@/models/shift";
import type {
  ListShiftWithRosterStatus,
  Shift,
  ShiftVolunteer,
} from "@/models/shift";
import { sortTodayShifts } from "@/components/dashboard/admin/utils";

const base = Temporal.Instant.from("2026-12-22T18:00:00Z");

const makeListShift = (
  id: string,
  startAt: Temporal.Instant,
  endAt: Temporal.Instant,
  canceled = false,
): ListShiftWithRosterStatus => ({
  id,
  date: "2026-12-22",
  startAt,
  endAt,
  canceled,
  termPublished: true,
  status: "scheduled",
  className: "Test Class",
  classDescription: null,
  attendance: [],
  coverageRequests: [],
});

const makeVolunteer = (
  id: string,
  name: string,
  attendance: ShiftVolunteer["attendance"] = null,
  status: UserStatus = UserStatus.active,
): ShiftVolunteer => ({
  id,
  name,
  lastName: "Tester",
  email: `${id}@example.org`,
  role: Role.volunteer,
  status,
  emailVerified: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  attendance,
});

const makeAttendance = (
  shiftId: string,
  volunteerUserId: string,
  status: "present" | "late" | "absent" | "excused",
  checkedInAt: Temporal.Instant | null = null,
) => ({ shiftId, volunteerUserId, status, checkedInAt });

const makeShiftModel = (
  id: string,
  startAt: Temporal.Instant,
  endAt: Temporal.Instant,
  volunteers: ShiftVolunteer[],
  canceled = false,
): Shift => ({
  id,
  date: "2026-12-22",
  startAt,
  endAt,
  canceled,
  termPublished: true,
  status: "scheduled",
  class: {
    id: `course-${id}`,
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
  volunteers,
  coverageRequests: [],
});

it("shows the cancelled request ahead of an earlier withdrawal", () => {
  const volunteer = makeVolunteer("v", "Ari");
  const shift = makeShiftModel(
    "s",
    base,
    base.add({ hours: 1 }),
    [volunteer],
    true,
  );
  const request = {
    shiftId: shift.id,
    requestingVolunteer: volunteer,
    requestedAt: base,
  };
  shift.coverageRequests = [
    { ...request, id: "first", status: "withdrawn" },
    { ...request, id: "second", status: "cancelled" },
  ];
  expect(
    getSingleShiftWithPersonalContext(shift, volunteer.id, {
      includeVolunteers: true,
    }).coverageRequest?.id,
  ).toBe("second");
});

describe("admin dashboard helpers", () => {
  it("hides cancelled shifts and sorts today’s remaining shifts by state and start time", () => {
    const now = base.add({ minutes: 30 });
    const shifts = [
      makeListShift(
        "cancelled",
        base.add({ hours: 1 }),
        base.add({ hours: 2 }),
        true,
      ),
      makeListShift(
        "complete",
        base.subtract({ hours: 2 }),
        base.subtract({ hours: 1 }),
      ),
      makeListShift(
        "upcoming-later",
        base.add({ hours: 3 }),
        base.add({ hours: 4 }),
      ),
      makeListShift(
        "upcoming-sooner",
        base.add({ hours: 2 }),
        base.add({ hours: 3 }),
      ),
      makeListShift("active", base, base.add({ hours: 1 })),
    ];

    expect(sortTodayShifts(shifts, now).map((s) => s.id)).toEqual([
      "active",
      "upcoming-sooner",
      "upcoming-later",
      "complete",
    ]);
  });

  it("builds and ranks attendance alerts while skipping deactivated, cancelled, unstarted, grace-period, present, and excused entries", () => {
    const now = base.add({ minutes: 35 });
    const shifts = [
      makeShiftModel("finished-missed", base.subtract({ hours: 1 }), base, [
        makeVolunteer("v-missed", "Mira"),
        makeVolunteer("v-inactive", "Ian", null, UserStatus.inactive),
        makeVolunteer(
          "v-present",
          "Priya",
          makeAttendance(
            "finished-missed",
            "v-present",
            "present",
            base.subtract({ hours: 1 }),
          ),
        ),
        makeVolunteer(
          "v-excused",
          "Eli",
          makeAttendance("finished-missed", "v-excused", "excused"),
        ),
      ]),
      makeShiftModel("active-closed", base, base.add({ hours: 1 }), [
        makeVolunteer("v-closed", "Chloe"),
        makeVolunteer(
          "v-absent",
          "Alex",
          makeAttendance("active-closed", "v-absent", "absent"),
        ),
        makeVolunteer(
          "v-late",
          "Liam",
          makeAttendance(
            "active-closed",
            "v-late",
            "late",
            base.add({ minutes: 18 }),
          ),
        ),
      ]),
      makeShiftModel(
        "active-overdue",
        base.add({ minutes: 15 }),
        base.add({ hours: 1, minutes: 15 }),
        [makeVolunteer("v-overdue", "Owen")],
      ),
      makeShiftModel(
        "within-grace",
        base.add({ minutes: 25 }),
        base.add({ hours: 1, minutes: 25 }),
        [makeVolunteer("v-grace", "Grace")],
      ),
      makeShiftModel(
        "cancelled",
        base,
        base.add({ hours: 1 }),
        [makeVolunteer("v-cancelled", "Caleb")],
        true,
      ),
      makeShiftModel(
        "upcoming",
        base.add({ hours: 2 }),
        base.add({ hours: 3 }),
        [makeVolunteer("v-upcoming", "Uma")],
      ),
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
    expect(alerts[4]).toMatchObject({ checkedInAt: base.add({ minutes: 18 }) });
  });

  it("enforces exact lateAfter, close, and endAt threshold boundaries", () => {
    const s = makeShiftModel("boundary", base, base.add({ hours: 1 }), [
      makeVolunteer("v1", "Sam"),
    ]);

    expect(buildAttendanceAlerts([s], base.add({ minutes: 15 }))).toEqual([]);
    expect(
      buildAttendanceAlerts(
        [s],
        base.add({ minutes: 15, milliseconds: 1 }),
      ).map((a) => a.status),
    ).toEqual(["overdue"]);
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
    expect(
      buildAttendanceAlerts([s], base.add({ hours: 1 })).map((a) => a.status),
    ).toEqual(["missed-shift"]);
  });

  it("advances server alert status monotonically and never downgrades on lagging client clocks", () => {
    const end = base.add({ hours: 1 });
    const early = shiftTiming(base, end, base.add({ minutes: 20 }));
    const closed = shiftTiming(base, end, base.add({ minutes: 35 }));
    const finished = shiftTiming(base, end, end);

    expect(resolveLiveAlertStatus("overdue", closed)).toBe("missed-check-in");
    expect(resolveLiveAlertStatus("overdue", finished)).toBe("missed-shift");
    expect(resolveLiveAlertStatus("missed-check-in", finished)).toBe(
      "missed-shift",
    );
    expect(resolveLiveAlertStatus("missed-shift", early)).toBe("missed-shift");
    expect(resolveLiveAlertStatus("missed-check-in", early)).toBe(
      "missed-check-in",
    );
    expect(resolveLiveAlertStatus("late", finished)).toBe("late");
  });

  it("agrees with summarizeRosterAttendance on missing and late counts for mixed active/inactive rosters", () => {
    const shift = makeShiftModel("agreement", base, base.add({ hours: 1 }), [
      makeVolunteer("v-missing", "Mia"),
      makeVolunteer("v-inactive-null", "Ian", null, UserStatus.inactive),
      makeVolunteer(
        "v-inactive-absent",
        "Ira",
        makeAttendance("agreement", "v-inactive-absent", "absent"),
        UserStatus.inactive,
      ),
      makeVolunteer(
        "v-inactive-late",
        "Ivy",
        makeAttendance(
          "agreement",
          "v-inactive-late",
          "late",
          base.add({ minutes: 20 }),
        ),
        UserStatus.inactive,
      ),
    ]);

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

  it("groups coverage requests by explicit Vancouver date regardless of browser timezone", () => {
    const startAt = Temporal.Instant.from("2026-07-16T01:00:00Z"); // 2026-07-15 6:00 p.m. PDT
    const item = {
      id: "cov-1",
      shift: { startAt, endAt: startAt.add({ hours: 1 }) },
    } as Parameters<typeof groupCoverageItemsByDay>[0][number];

    expect(
      groupCoverageItemsByDay([item], NEURON_TIMEZONE).map((g) =>
        g.date.toString(),
      ),
    ).toEqual(["2026-07-15"]);
    expect(
      groupCoverageItemsByDay([item], "UTC").map((g) => g.date.toString()),
    ).toEqual(["2026-07-16"]);
  });
});
