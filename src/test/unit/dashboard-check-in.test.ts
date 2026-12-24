import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import {
  CHECK_IN_LOOKAHEAD_HOURS,
  isDashboardCheckInShift,
} from "@/components/dashboard/check-in-status";

const startAt = Temporal.Instant.from("2026-12-21T18:00Z");
const shift: ListShiftWithPersonalStatus = {
  id: "shift",
  date: "2026-12-21",
  startAt,
  endAt: startAt.add({ hours: 1 }),
  canceled: false,
  termPublished: true,
  status: "scheduled",
  className: "Chair Fit",
  classDescription: null,
  assigned: true,
  attendance: undefined,
};
const at = (minutes: number) => startAt.add({ minutes });

describe("Dashboard check-in eligibility", () => {
  it.each([-16, -15, 0, 15, 30])(
    "offers countdown or check-in at %i minutes",
    (minutes) => {
      expect(isDashboardCheckInShift(shift, at(minutes))).toBe(true);
    },
  );
  it("excludes cancelled and transferred shifts", () => {
    expect(isDashboardCheckInShift({ ...shift, canceled: true }, at(0))).toBe(
      false,
    );
    expect(isDashboardCheckInShift({ ...shift, assigned: false }, at(0))).toBe(
      false,
    );
  });
  it("excludes shifts outside the check-in window and at the exact end", () => {
    expect(
      isDashboardCheckInShift(shift, at(30).add({ milliseconds: 1 })),
    ).toBe(false);
    expect(isDashboardCheckInShift({ ...shift, endAt: at(10) }, at(10))).toBe(
      false,
    );
    expect(
      isDashboardCheckInShift(shift, at(-CHECK_IN_LOOKAHEAD_HOURS * 60)),
    ).toBe(false);
  });
  it("keeps checked-in and excused confirmations until the shift ends", () => {
    for (const status of ["present", "late", "excused"] as const) {
      const checkedIn = {
        ...shift,
        attendance: {
          shiftId: shift.id,
          volunteerUserId: "volunteer",
          status,
          checkedInAt: at(0),
        },
      };
      expect(isDashboardCheckInShift(checkedIn, at(45))).toBe(true);
      expect(isDashboardCheckInShift(checkedIn, at(60))).toBe(false);
    }
  });
  it("does not offer missed shifts or roster responses", () => {
    expect(
      isDashboardCheckInShift(
        {
          ...shift,
          attendance: {
            shiftId: shift.id,
            volunteerUserId: "volunteer",
            status: "absent",
            checkedInAt: null,
          },
        },
        at(0),
      ),
    ).toBe(false);
    const { attendance: _attendance, ...roster } = shift;
    expect(isDashboardCheckInShift(roster, at(0))).toBe(false);
  });
});
