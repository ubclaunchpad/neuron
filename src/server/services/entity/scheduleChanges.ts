import { and, eq, gt, inArray, not, type SQL } from "drizzle-orm";
import type { Transaction } from "@/server/db";
import { CoverageStatus } from "@/models/api/coverage";
import { ShiftImpact, type ShiftChange } from "@/models/api/schedule";
import type { Holiday } from "@/models/api/term";
import {
  course,
  coverageRequest,
  shift,
  shiftAttendance,
  user,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { cancelledShift } from "@/server/notifications/registry";
import { groupBy } from "@/utils/arrayUtils";
import type { IShiftService } from "./shiftService";

export function invalid(message: string): never {
  throw new NeuronError(message, NeuronErrorCodes.BAD_REQUEST);
}

export function assertOwned(
  ids: string[],
  owned: ReadonlyMap<string, unknown>,
  label: string,
) {
  if (new Set(ids).size !== ids.length || ids.some((id) => !owned.has(id))) {
    invalid(`Unknown or repeated ${label}. Reload the editor and try again.`);
  }
}

export function assertHolidays(holidays: Holiday[]) {
  const seen = new Set<string>();
  for (const { startsOn, endsOn } of holidays) {
    if (startsOn > endsOn) invalid("A holiday cannot end before it starts.");
    const range = startsOn + "/" + endsOn;
    if (seen.has(range)) invalid("Remove duplicate holiday ranges.");
    seen.add(range);
  }
}

export type TermDates = { startDate: string; endDate: string };

export function assertValidDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  term: TermDates,
) {
  if ((start ?? term.startDate) > (end ?? term.endDate)) {
    invalid("A schedule's end date can't be before its start date.");
  }
}

export function emptyImpact(notifies: boolean): ShiftImpact {
  return { changes: [], activity: [], notifies };
}

// A term holiday or manual cancellation may race the review even when
// the class revision is unchanged. Compare again inside the save transaction.
export function assertReviewed(actual: ShiftImpact, reviewed?: ShiftImpact) {
  if (!reviewed) {
    if (actual.changes.length)
      invalid("Review the affected shifts before saving.");
    return;
  }
  // Parsing puts the keys of both sides in the same order.
  const [now, seen] = [actual, reviewed].map((impact) =>
    ShiftImpact.parse(impact),
  ) as [ShiftImpact, ShiftImpact];
  if (JSON.stringify(now.activity) !== JSON.stringify(seen.activity))
    invalid(
      "Coverage or attendance changed. Save again to review the affected shifts.",
    );
  if (JSON.stringify(now.changes) !== JSON.stringify(seen.changes))
    invalid("The affected shifts changed. Save again to review the new dates.");
  if (now.changes.length && now.notifies !== seen.notifies)
    invalid(
      "The term's visibility changed. Save again to review who gets an email.",
    );
}

export type UpcomingShift = Awaited<
  ReturnType<typeof lockUpcomingShifts>
>[number];

/** Locks the live shifts that have yet to start, in date order. */
export async function lockUpcomingShifts(
  tx: Transaction,
  where: SQL | undefined,
) {
  const rows = await tx
    .select({
      id: shift.id,
      startAt: shift.startAt,
      endAt: shift.endAt,
      date: shift.date,
      classId: course.id,
      className: course.name,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .where(
      and(
        where,
        not(shift.canceled),
        gt(shift.startAt, Temporal.Now.instant()),
      ),
    )
    .orderBy(shift.id)
    .for("update", { of: shift });
  // A shift can start while we wait for its lock.
  const lockedAt = Temporal.Now.instant();
  return rows
    .filter((row) => Temporal.Instant.compare(row.startAt, lockedAt) > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/**
 * Adds changes to the review, with the coverage and check-ins on their shifts.
 * Coverage and check-in writers take the shift lock too, so read them in a new
 * statement once the shifts are locked.
 */
export async function reviewChanges(
  tx: Transaction,
  impact: ShiftImpact,
  changes: (Omit<ShiftChange, "shifts"> & { shifts: UpcomingShift[] })[],
) {
  const ids = changes.flatMap(({ shifts }) => shifts.map((row) => row.id));
  if (!ids.length) return;
  const attendance = await tx
    .select({
      shiftId: shiftAttendance.shiftId,
      userId: shiftAttendance.userId,
      status: shiftAttendance.status,
      checkedInAt: shiftAttendance.checkedInAt,
    })
    .from(shiftAttendance)
    .where(inArray(shiftAttendance.shiftId, ids));
  const coverage = await tx
    .select({
      shiftId: coverageRequest.shiftId,
      id: coverageRequest.id,
      status: coverageRequest.status,
      version: coverageRequest.version,
      name: user.name,
      lastName: user.lastName,
    })
    .from(coverageRequest)
    .leftJoin(user, eq(user.id, coverageRequest.coveredByVolunteerUserId))
    .where(
      and(
        inArray(coverageRequest.shiftId, ids),
        inArray(coverageRequest.status, [
          CoverageStatus.open,
          CoverageStatus.resolved,
        ]),
      ),
    );
  impact.activity.push(
    ...[
      ...attendance.map((row) =>
        JSON.stringify([row.shiftId, row.userId, row.status, row.checkedInAt]),
      ),
      ...coverage.map((row) =>
        JSON.stringify([row.id, row.version, row.status]),
      ),
    ].sort(),
  );
  const attended = groupBy(attendance, (row) => row.shiftId);
  const requested = groupBy(coverage, (row) => row.shiftId);
  for (const { shifts, ...change } of changes)
    impact.changes.push({
      ...change,
      shifts: shifts.map(({ id, date }) => {
        const requests = requested.get(id) ?? [];
        const covered = requests.filter(
          (row) => row.status === CoverageStatus.resolved,
        );
        return {
          id,
          date,
          openRequests: requests.length - covered.length,
          coveredBy: covered
            // A deleted account leaves its coverage without a name.
            .flatMap(({ name, lastName }) =>
              name ? [`${name} ${lastName}`] : [],
            )
            .sort(),
          attendance: attended.get(id)?.length ?? 0,
        };
      }),
    });
}

/** Cancels the shifts a schedule has left and sends its staff one summary. */
export async function cancelRemaining(
  service: IShiftService,
  {
    shifts,
    schedule,
    reason: cancelReason = "",
  }: { shifts: UpcomingShift[]; schedule: string; reason?: string },
  tx: Transaction,
) {
  const [first] = shifts;
  if (!first) return;
  const summary = {
    summary: {
      schedule,
      shifts: shifts.map(({ startAt }) => cancelledShift(startAt)),
    },
  };
  for (const { id } of shifts)
    await service.cancelShift(
      { shiftId: id, cancelReason },
      tx,
      id === first.id ? summary : "included",
    );
}
