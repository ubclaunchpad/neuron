import { coveragePhase } from "@/components/coverage/detail-status";
import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import {
  attendanceMessage,
  formatRosterAttendanceSummary,
  rosterAttendanceMessage,
  shiftStaffingSummary,
  summarizeRosterAttendance,
} from "@/components/schedule/detail-status";
import { shiftTiming } from "@/models/check-in";
import { UserStatus } from "@/models/interfaces";
import type {
  ListShift,
  ListShiftWithPersonalStatus,
  ListShiftWithRosterStatus,
  ShiftCoverageSummary,
} from "@/models/shift";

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
    ["cancelled", false, true, "cancelled"],
    ["cancelled", true, false, "cancelled"],
  ] as const)(
    "%s with started=%s and cancelled=%s becomes %s",
    (status, started, cancelled, expected) => {
      expect(coveragePhase(status, started, cancelled)).toBe(expected);
    },
  );
});

describe("admin roster attendance summary", () => {
  const attendance = (
    volunteerUserId: string,
    status: "present" | "late" | "absent" | "excused",
  ) => ({
    shiftId: "s",
    volunteerUserId,
    status,
    checkedInAt: start,
  });

  const volunteer = (
    id: string,
    status: "present" | "late" | "absent" | "excused" | null,
    options?: {
      accountStatus?: UserStatus;
      coveringFor?: { id: string };
    },
  ) => ({
    id,
    status: options?.accountStatus ?? UserStatus.active,
    coveringFor: options?.coveringFor,
    attendance: status ? attendance(id, status) : null,
  });

  it("stays silent before the shift starts or when all active volunteers are on time", () => {
    expect(
      rosterAttendanceMessage(at(-300), [volunteer("v1", null)]),
    ).toBeNull();
    expect(
      rosterAttendanceMessage(at(3600), [
        volunteer("v1", "present"),
        volunteer("v2", "excused"),
      ]),
    ).toBeNull();
  });

  it("ignores volunteers who were replaced by a covering volunteer", () => {
    expect(
      rosterAttendanceMessage(at(3600), [
        volunteer("orig", null),
        volunteer("cover", "present", { coveringFor: { id: "orig" } }),
      ]),
    ).toBeNull();
  });

  it("escalates missing check-ins from info to warning to error across the shift", () => {
    const volunteers = [volunteer("v1", "present"), volunteer("v2", null)];
    expect(rosterAttendanceMessage(at(300), volunteers)).toEqual({
      heading: "1 volunteer not checked in",
      detail: "1 of 2 checked in",
      tone: "info",
    });
    expect(rosterAttendanceMessage(at(1200), volunteers)).toEqual({
      heading: "1 volunteer not checked in",
      detail: "1 of 2 checked in",
      tone: "warning",
    });
    expect(rosterAttendanceMessage(at(1801), volunteers)).toEqual({
      heading: "1 volunteer didn’t check in",
      detail: "1 of 2 checked in",
      tone: "error",
    });
    expect(rosterAttendanceMessage(at(3600), volunteers)).toEqual({
      heading: "1 volunteer didn’t check in",
      detail: "1 of 2 checked in",
      tone: "error",
    });
  });

  it("summarizes late check-ins alone and combined with missing check-ins", () => {
    expect(
      rosterAttendanceMessage(at(3600), [
        volunteer("v1", "present"),
        volunteer("v2", "late"),
      ]),
    ).toEqual({
      heading: "1 volunteer checked in late",
      detail: "2 of 2 checked in",
      tone: "warning",
    });

    expect(
      rosterAttendanceMessage(at(3600), [
        volunteer("v1", "present"),
        volunteer("v2", "late"),
        volunteer("v3", null),
      ]),
    ).toEqual({
      heading: "1 didn’t check in · 1 late",
      detail: "2 of 3 checked in",
      tone: "error",
    });
  });

  it("accounts for excused volunteers consistently and excludes deactivated volunteers without non-absent attendance", () => {
    const volunteers = [
      volunteer("v1", "present"),
      volunteer("v2", "excused"),
      volunteer("v3", null),
      volunteer("v4", null, { accountStatus: UserStatus.inactive }),
      volunteer("v5", "absent", { accountStatus: UserStatus.inactive }),
      volunteer("v6", "late", { accountStatus: UserStatus.inactive }),
    ];

    const summary = summarizeRosterAttendance(volunteers);
    expect(summary).toEqual({
      activeCount: 4,
      expectedCount: 3,
      checkedInCount: 2,
      lateCount: 1,
      excusedCount: 1,
      missingCount: 1,
    });
    expect(formatRosterAttendanceSummary(summary)).toBe(
      "2 of 3 checked in · 1 excused",
    );
    expect(rosterAttendanceMessage(at(3600), volunteers)).toEqual({
      heading: "1 didn’t check in · 1 late",
      detail: "2 of 3 checked in · 1 excused",
      tone: "error",
    });
  });
});

describe("shift preview staffing", () => {
  const base = {
    id: "s1",
    date: "2026-05-19",
    startAt: start,
    endAt: end,
    canceled: false,
    termPublished: true,
    status: "scheduled",
    className: "Art",
    classDescription: null,
  } as unknown as ListShift;
  const person = (id: string) =>
    ({
      id,
      name: id,
      lastName: "",
    }) as ShiftCoverageSummary["requestingVolunteer"];
  const request = (
    status: ShiftCoverageSummary["status"],
    requester: string,
    coveredBy?: string,
  ) =>
    ({
      id: `r-${requester}`,
      requestedAt: start,
      status,
      requesterCheckedIn: false,
      requestingVolunteer: person(requester),
      coveredByVolunteer: coveredBy ? person(coveredBy) : null,
    }) satisfies ShiftCoverageSummary;
  const roster = (
    statuses: UserStatus[],
    requests: ShiftCoverageSummary[] = [],
    overrides: Partial<ListShift> = {},
  ): ListShiftWithRosterStatus => ({
    ...base,
    ...overrides,
    attendance: statuses.map((status, index) => ({
      volunteer: { ...person(`v${index}`), status },
      attendance: null,
    })),
    coverageRequests: requests,
  });
  const personal = (
    overrides: Partial<ListShiftWithPersonalStatus>,
  ): ListShiftWithPersonalStatus => ({
    ...base,
    assigned: false,
    ...overrides,
  });
  const upcoming = { finished: false };

  it("counts the active roster and its open requests", () => {
    const shift = roster(
      [UserStatus.active, UserStatus.active, UserStatus.inactive],
      [request("open", "v0"), request("resolved", "v1", "v9")],
    );
    expect(shiftStaffingSummary(shift, "admin", upcoming)).toBe(
      "2 volunteers · 1 needs cover",
    );
    expect(shiftStaffingSummary(roster([]), "admin", upcoming)).toBe(
      "No volunteers",
    );
  });

  it("stops asking for cover once a shift is over or cancelled", () => {
    const requests = [request("open", "v0")];
    expect(
      shiftStaffingSummary(roster([UserStatus.active], requests), "admin", {
        finished: true,
      }),
    ).toBe("1 volunteer");
    expect(
      shiftStaffingSummary(
        roster([UserStatus.active], requests, { canceled: true }),
        "admin",
        upcoming,
      ),
    ).toBe("1 volunteer");
  });

  it("tells a volunteer where they stand", () => {
    expect(
      shiftStaffingSummary(personal({ assigned: true }), "me", upcoming),
    ).toBe("You’re on this shift");
    expect(
      shiftStaffingSummary(
        personal({ assigned: true, coverageRequest: request("open", "me") }),
        "me",
        upcoming,
      ),
    ).toBe("You asked for cover");
    expect(
      shiftStaffingSummary(
        personal({ coverageRequest: request("resolved", "me", "v2") }),
        "me",
        upcoming,
      ),
    ).toBe("Someone is covering for you");
    expect(
      shiftStaffingSummary(
        personal({
          assigned: true,
          coverageRequest: request("resolved", "v2", "me"),
        }),
        "me",
        upcoming,
      ),
    ).toBe("You’re covering this shift");
    expect(shiftStaffingSummary(personal({}), "me", upcoming)).toBeNull();
  });

  it("puts a volunteer's line in the past once the shift is over", () => {
    const finished = { finished: true };
    expect(
      shiftStaffingSummary(personal({ assigned: true }), "me", finished),
    ).toBe("You were on this shift");
    expect(
      shiftStaffingSummary(
        personal({ assigned: true, coverageRequest: request("open", "me") }),
        "me",
        finished,
      ),
    ).toBe("You were on this shift");
    expect(
      shiftStaffingSummary(
        personal({ coverageRequest: request("resolved", "me", "v2") }),
        "me",
        finished,
      ),
    ).toBe("Someone covered for you");
  });

  it("says nothing about staffing to viewers without a roster", () => {
    expect(shiftStaffingSummary(base, "instructor", upcoming)).toBeNull();
  });
});
