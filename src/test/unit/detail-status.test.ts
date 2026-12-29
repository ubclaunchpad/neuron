import { coveragePhase } from "@/components/coverage/detail-status";
import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import {
  attendanceMessage,
  formatRosterAttendanceSummary,
  rosterAttendanceMessage,
  shiftBadge,
  shiftStaffingSummary,
  summarizeRosterAttendance,
} from "@/components/schedule/detail-status";
import { shiftTiming } from "@/models/check-in";
import { AttendanceStatus, UserStatus } from "@/models/interfaces";
import type {
  ListShift,
  ListShiftWithPersonalStatus,
  ListShiftWithRosterStatus,
  ShiftAttendanceSummary,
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
      attendanceMessage(
        start,
        shiftTiming(start, finish, finish),
        null,
        false,
        "America/Vancouver",
      )?.heading,
    ).toBe("Missed shift");
  });
  it.each([
    [-1200, "Check-in at"],
    [-300, "Check-in until"],
    [950, "Check in by"],
  ] as const)("describes check-in at %i seconds", (seconds, label) => {
    expect(
      attendanceMessage(start, at(seconds), null, false, "America/Vancouver")
        ?.heading,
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
      attendanceMessage(start, at(5), attendance, false, "America/Vancouver")
        ?.heading,
    ).toContain(label);
  });
  it("keeps distant shifts quiet unless coverage is pending", () => {
    expect(
      attendanceMessage(start, at(-86400), null, false, "America/Vancouver"),
    ).toBeNull();
    expect(
      attendanceMessage(start, at(-86400), null, true, "America/Vancouver")
        ?.heading,
    ).toBe("Coverage requested");
  });
  it("keeps responsibility with the requester after an unfilled shift starts", () => {
    expect(
      attendanceMessage(start, at(300), null, true, "America/Vancouver")
        ?.heading,
    ).toBe("Nobody took your shift");
    expect(at(300).canCheckIn).toBe(true);
    expect(
      attendanceMessage(start, at(1801), null, true, "America/Vancouver")
        ?.heading,
    ).toBe("Missed check-in");
    expect(
      attendanceMessage(start, at(3600), null, true, "America/Vancouver")
        ?.heading,
    ).toBe("Missed shift");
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
      "America/Vancouver",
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
    expect(
      attendanceMessage(start, at(-300), null, true, "America/Vancouver")
        ?.detail,
    ).toContain("closes your request");
    expect(
      attendanceMessage(start, at(950), null, true, "America/Vancouver")?.tone,
    ).toBe("warning");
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
    {
      coveredBy,
      checkedIn = false,
    }: { coveredBy?: string; checkedIn?: boolean } = {},
  ) =>
    ({
      id: `r-${requester}`,
      requestedAt: start,
      status,
      requesterCheckedIn: checkedIn,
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
  const attended = (status: AttendanceStatus) =>
    ({
      shiftId: "s1",
      volunteerUserId: "me",
      status,
      checkedInAt: start,
    }) as ShiftAttendanceSummary;
  const upcoming = { started: false, finished: false };
  const inProgress = { started: true, finished: false };
  const finished = { started: true, finished: true };
  const active = [UserStatus.active, UserStatus.active];

  describe("for staff who see the roster", () => {
    it("counts the roster and its open requests", () => {
      const shift = roster(active, [
        request("open", "v0"),
        request("resolved", "v1", { coveredBy: "v9" }),
      ]);
      expect(shiftStaffingSummary(shift, "admin", upcoming)).toBe(
        "2 volunteers · 1 needs cover",
      );
      expect(shiftStaffingSummary(roster([]), "admin", upcoming)).toBe(
        "No volunteers",
      );
    });

    it("counts deactivated volunteers, whose requests still stand", () => {
      const shift = roster([UserStatus.inactive], [request("open", "v0")]);
      expect(shiftStaffingSummary(shift, "admin", upcoming)).toBe(
        "1 volunteer · 1 needs cover",
      );
    });

    it("agrees the verb with more than one open request", () => {
      const shift = roster(active, [
        request("open", "v0"),
        request("open", "v1"),
      ]);
      expect(shiftStaffingSummary(shift, "admin", upcoming)).toBe(
        "2 volunteers · 2 need cover",
      );
    });

    it("leaves out requesters who checked in", () => {
      const shift = roster(active, [
        request("open", "v0", { checkedIn: true }),
      ]);
      expect(shiftStaffingSummary(shift, "admin", upcoming)).toBe(
        "2 volunteers",
      );
    });

    it.each([
      ["started", inProgress, {}],
      ["finished", finished, {}],
      ["cancelled", upcoming, { canceled: true }],
    ] as const)(
      "stops asking for cover once the shift has %s",
      (_, timing, overrides) => {
        const shift = roster(active, [request("open", "v0")], overrides);
        expect(shiftStaffingSummary(shift, "admin", timing)).toBe(
          "2 volunteers",
        );
      },
    );
  });

  describe("for a volunteer", () => {
    const covered = (requester: string, coveredBy: string) =>
      request("resolved", requester, { coveredBy });
    const present = attended(AttendanceStatus.present);
    it.each([
      ["assigned", { assigned: true }, upcoming, "You’re on this shift"],
      ["not on it", {}, upcoming, null],
      [
        "asking for cover",
        { assigned: true, coverageRequest: request("open", "me") },
        upcoming,
        "You asked for cover",
      ],
      [
        "covered by someone",
        { coverageRequest: covered("me", "v2") },
        upcoming,
        "Someone is covering for you",
      ],
      [
        "covering",
        { assigned: true, coverageRequest: covered("v2", "me") },
        upcoming,
        "You’re covering this shift",
      ],
      // Requests that can no longer be taken leave the shift theirs.
      [
        "still asking once it starts",
        { assigned: true, coverageRequest: request("open", "me") },
        inProgress,
        "You’re on this shift",
      ],
      [
        "checked in after asking",
        {
          assigned: true,
          coverageRequest: request("open", "me", { checkedIn: true }),
        },
        upcoming,
        "You’re on this shift",
      ],
      [
        "resolved with nobody taking it",
        { assigned: true, coverageRequest: request("resolved", "me") },
        upcoming,
        "You’re on this shift",
      ],
      // Past shifts.
      [
        "present",
        { assigned: true, attendance: present },
        finished,
        "You were on this shift",
      ],
      [
        "late",
        { assigned: true, attendance: attended(AttendanceStatus.late) },
        finished,
        "You were on this shift",
      ],
      [
        "never checked in",
        { assigned: true },
        finished,
        "You missed this shift",
      ],
      [
        "absent",
        { assigned: true, attendance: attended(AttendanceStatus.absent) },
        finished,
        "You missed this shift",
      ],
      [
        "excused",
        { assigned: true, attendance: attended(AttendanceStatus.excused) },
        finished,
        "You were excused",
      ],
      [
        "covered by someone, after",
        { coverageRequest: covered("me", "v2") },
        finished,
        "Someone covered for you",
      ],
      ...(
        [
          [AttendanceStatus.present, "You covered this shift"],
          [AttendanceStatus.late, "You covered this shift"],
          [AttendanceStatus.excused, "You were excused"],
          [AttendanceStatus.absent, "You missed this shift"],
          [null, "You missed this shift"],
        ] as const
      ).map(
        ([status, expected]) =>
          [
            `covering, after, ${status ?? "never checked in"}`,
            {
              assigned: true,
              coverageRequest: covered("v2", "me"),
              attendance: status ? attended(status) : undefined,
            },
            finished,
            expected,
          ] as const,
      ),
    ] as const)("%s", (_, overrides, timing, expected) => {
      expect(shiftStaffingSummary(personal(overrides), "me", timing)).toBe(
        expected,
      );
    });

    it("never says they missed a cancelled shift", () => {
      const shift = personal({ assigned: true, canceled: true });
      expect(shiftStaffingSummary(shift, "me", finished)).toBeNull();
    });
  });

  it("says nothing about staffing to viewers without a roster", () => {
    expect(shiftStaffingSummary(base, "instructor", upcoming)).toBeNull();
  });
});

describe("shift badge", () => {
  const upcoming = { started: false, finished: false, soon: false };
  it.each([
    ["Upcoming", false, upcoming],
    ["Starting soon", false, { ...upcoming, soon: true }],
    ["In progress", false, { ...upcoming, started: true }],
    ["Complete", false, { ...upcoming, started: true, finished: true }],
    ["Cancelled", true, { ...upcoming, started: true, finished: true }],
  ] as const)("reads %s", (label, canceled, timing) => {
    expect(shiftBadge(canceled, timing).label).toBe(label);
  });
});
