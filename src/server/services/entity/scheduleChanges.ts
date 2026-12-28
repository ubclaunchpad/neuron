import { and, eq, inArray, type SQL } from "drizzle-orm";
import type { Transaction } from "@/server/db";
import type { ScheduleRule } from "@/models/schedule";
import {
  expandScheduleOccurrences,
  planMeeting,
  scheduleTimeZone,
  type Meeting,
} from "./scheduleRule";
import type { ShiftImpact } from "@/models/api/schedule";
import {
  course,
  coverageRequest,
  schedule,
  shift,
  shiftAttendance,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { cancelledShift } from "@/server/notifications/registry";
import type { IShiftService } from "./shiftService";
import type { Holiday } from "@/models/api/term";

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

// A term holiday or manual cancellation may race the review even when
// the class revision is unchanged. Compare again inside the save transaction.
export function assertReviewed(actual: ShiftImpact, reviewed?: ShiftImpact) {
  if (!reviewed) {
    if (actual.create.length || actual.cancel.length)
      invalid("Review the affected shifts before saving.");
    return;
  }
  for (const key of ["activity", "cancel", "create", "skipped"] as const) {
    const current = actual[key] ?? [];
    const expected = reviewed[key] ?? [];
    if (
      current.length !== expected.length ||
      JSON.stringify([...current].sort()) !==
        JSON.stringify([...expected].sort())
    ) {
      invalid(
        key === "activity"
          ? "Coverage or attendance changed. Save again to review the affected shifts."
          : "The affected shifts changed. Save again to review the new dates.",
      );
    }
  }
}

// Sortable by date. The zone ID lets the review name each schedule's zone.
function describeOccurrence(
  name: string,
  start: Temporal.PlainDateTime,
  end: Temporal.PlainDateTime,
  timeZone: string,
) {
  return `${start.toPlainDate().toString()} · ${start.toPlainTime().toString({ smallestUnit: "minute" })}–${end.toPlainTime().toString({ smallestUnit: "minute" })} ${timeZone} · ${name}`;
}

export function emptyImpact(): ShiftImpact {
  return { cancel: [], create: [], skipped: [] };
}

// Additions, replacements and extensions differ in the part of the rule
// that is new. The recurrence anchor can be earlier than the first new date.
export function planNewShifts(
  impact: ShiftImpact,
  name: string,
  {
    rule,
    minutes,
    from,
    through,
    anchor = from,
    holidays,
    excluded,
  }: {
    rule: ScheduleRule;
    minutes: number;
    from: string;
    through: string;
    anchor?: string;
    holidays: Holiday[];
    excluded: Set<string>;
  },
): Meeting[] {
  const meetings: Meeting[] = [];
  for (const date of expandScheduleOccurrences(
    rule,
    anchor,
    through,
    holidays,
  )) {
    if (date.toString() < from) continue;
    const start = date.toPlainDateTime(rule.localStartTime);
    const description = describeOccurrence(
      name,
      start,
      start.add({ minutes }),
      rule.tzid,
    );
    if (excluded.has(date.toString())) {
      impact.skipped.push(description);
      continue;
    }
    const meeting = planMeeting(rule, date, minutes);
    if (
      Temporal.Instant.compare(
        meeting.startAt.toInstant(),
        Temporal.Now.instant(),
      ) <= 0
    )
      invalid(
        "The proposed start time has passed. Choose a later time or date.",
      );
    impact.create.push(description);
    meetings.push(meeting);
  }
  return meetings;
}

// Lock first, then inspect activity in a fresh statement. Coverage and check-in
// writers lock the shift too. A join in the locking query could miss their commit.
export async function planCancellations(
  tx: Transaction,
  where: SQL,
  impact: ShiftImpact,
  reason: "holiday" | "ending",
) {
  const rows = await tx
    .select({
      id: shift.id,
      startAt: shift.startAt,
      endAt: shift.endAt,
      date: shift.date,
      canceled: shift.canceled,
      name: course.name,
      rrule: schedule.rrule,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(schedule, eq(schedule.id, shift.scheduleId))
    .where(where)
    .orderBy(shift.id)
    .for("update", { of: shift });
  const now = Temporal.Now.instant();
  const live = rows.filter((row) => {
    if (row.canceled) return false;
    if (Temporal.Instant.compare(row.startAt, now) > 0) return true;
    if (reason === "ending")
      invalid(
        `${row.name} on ${row.date} has started. Choose a later effective date.`,
      );
    return false;
  });
  if (live.length) {
    const ids = live.map((row) => row.id);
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
      })
      .from(coverageRequest)
      .where(
        and(
          inArray(coverageRequest.shiftId, ids),
          inArray(coverageRequest.status, ["open", "resolved"]),
        ),
      );
    // Review activity together with the dates. Check-ins remain attached to
    // the old meeting and handoffs never transfer to a different commitment.
    const notes = new Map<string, Map<string, number>>();
    const record = (id: string, label: string, version: string) => {
      const labels = notes.get(id) ?? new Map<string, number>();
      labels.set(label, (labels.get(label) ?? 0) + 1);
      notes.set(id, labels);
      (impact.activity ??= []).push(version);
    };
    for (const row of attendance)
      record(
        row.shiftId,
        "attendance",
        JSON.stringify([row.shiftId, row.userId, row.status, row.checkedInAt]),
      );
    for (const row of coverage)
      record(
        row.shiftId,
        row.status === "open" ? "open coverage" : "filled coverage",
        JSON.stringify([row.id, row.version, row.status]),
      );
    // Describe each meeting at its schedule's wall time, like new ones.
    for (const row of live) {
      const timeZone = scheduleTimeZone(row.rrule);
      const description = describeOccurrence(
        row.name,
        row.startAt.toZonedDateTimeISO(timeZone).toPlainDateTime(),
        row.endAt.toZonedDateTimeISO(timeZone).toPlainDateTime(),
        timeZone,
      );
      const counts = [...(notes.get(row.id) ?? [])]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(
          ([label, count]) =>
            `${count} ${label} ${label === "attendance" ? "record" : "request"}${count === 1 ? "" : "s"}`,
        );
      impact.cancel.push([description, ...counts].join(" · "));
    }
  }
  live.sort((a, b) => a.date.localeCompare(b.date));
  return {
    displacedDates: live.map(({ date }) => date),
    canceledDates: rows.filter((row) => row.canceled).map((row) => row.date),
    async apply(
      service: IShiftService,
      batch?: { from: string; excludeUserIds?: string[] },
    ) {
      const summary = batch && {
        excludeUserIds: batch.excludeUserIds,
        summary: {
          from: batch.from,
          // A batch covers one schedule.
          timeZone: live[0] && scheduleTimeZone(live[0].rrule),
          shifts: live.map(({ startAt }) => cancelledShift(startAt)),
        },
      };
      for (const [i, row] of live.entries()) {
        await service.cancelShift(
          {
            shiftId: row.id,
            cancelReason:
              reason === "ending"
                ? "The class schedule has changed."
                : "This class is not held on this date.",
          },
          tx,
          summary && i > 0 ? "included" : summary,
        );
      }
    },
  };
}
