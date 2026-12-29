import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";
import { isSameTimeZone } from "@/lib/time-zone";
import type {
  CreateScheduleInput,
  UpdateScheduleInput,
} from "@/models/api/schedule";
import type { ScheduleDB, BlackoutDB, ShiftDB } from "@/server/db/schema";
import type { Holiday } from "@/models/api/term";
import type { Schedule, ScheduleRule, ScheduleStatus } from "@/models/schedule";
import {
  buildScheduleRuleFromRRule,
  expandScheduleOccurrences,
  planMeeting,
} from "./scheduleRule";
import {
  assertHolidays,
  assertValidDateRange,
  invalid,
  type TermDates,
} from "./scheduleChanges";

function samePattern(a: ScheduleRule, b: ScheduleRule) {
  switch (a.type) {
    case "single":
      return (
        b.type === "single" &&
        [...new Set(a.extraDates)].sort().join() ===
          [...new Set(b.extraDates)].sort().join()
      );
    case "weekly":
      return (
        b.type === "weekly" &&
        a.weekday === b.weekday &&
        a.interval === b.interval
      );
    case "monthly":
      return b.type === "monthly" && a.weekday === b.weekday && a.nth === b.nth;
  }
}

export function duration(start: Temporal.PlainTime, end: Temporal.PlainTime) {
  const minutes = start.until(end).total("minutes");
  if (minutes <= 0) invalid("End time must be after start time.");
  if (!Number.isInteger(minutes))
    invalid("Start and end times must be whole minutes.");
  return minutes;
}

/** A shift's wall time in its schedule's zone. */
export function localTime(instant: Temporal.Instant, timeZone: string) {
  return instant.toZonedDateTimeISO(timeZone).toPlainTime();
}

/** e.g. "Mondays weekly, 8–9AM" */
export function scheduleLabel(
  rule: ScheduleRule,
  start: Temporal.PlainTime,
  end: Temporal.PlainTime,
) {
  return `${formatScheduleRecurrence(rule, { style: "short" })}, ${formatTimeRange(start.toString(), end.toString())}`;
}

function scheduleHolidays(holidays: CreateScheduleInput["holidays"] = []) {
  const ranges = holidays.map(({ from, to }) => ({
    startsOn: from,
    endsOn: to,
  }));
  assertHolidays(ranges);
  return ranges;
}

export function prepareSchedule(input: CreateScheduleInput, term: TermDates) {
  const { localStartTime, localEndTime, rule, holidays, tzid, ...fields } =
    input;
  assertValidDateRange(input.effectiveStart, input.effectiveEnd, term);
  return {
    ...fields,
    rule: {
      ...rule,
      tzid: tzid ?? NEURON_TIMEZONE,
      localStartTime: localStartTime.toString(),
    },
    durationMinutes: duration(localStartTime, localEndTime),
    holidays: scheduleHolidays(holidays),
  };
}

export function resolveScheduleEdit(
  saved: ScheduleDB & { blackouts: BlackoutDB[] },
  input: UpdateScheduleInput,
  term: TermDates,
) {
  const oldRule = buildScheduleRuleFromRRule(saved.rrule);
  const oldStart = Temporal.PlainTime.from(oldRule.localStartTime);
  const oldEnd = oldStart.add({ minutes: saved.durationMinutes });
  const start = input.localStartTime ?? oldStart;
  const end = input.localEndTime ?? oldEnd;
  // A new zone moves every meeting even when the wall times stay the same.
  const tzid =
    input.tzid && !isSameTimeZone(input.tzid, oldRule.tzid)
      ? input.tzid
      : oldRule.tzid;
  const zoneChanged = tzid !== oldRule.tzid;
  const rule = {
    ...(input.rule ?? oldRule),
    tzid,
    localStartTime: start.toString(),
  };
  const patternChanged = !samePattern(oldRule, rule);
  const startChanged = !start.equals(oldStart);
  const timesChanged = startChanged || !end.equals(oldEnd);
  const effectiveStart =
    input.effectiveStart === undefined
      ? saved.effectiveStart
      : input.effectiveStart;
  const effectiveEnd =
    input.effectiveEnd === undefined ? saved.effectiveEnd : input.effectiveEnd;
  assertValidDateRange(effectiveStart, effectiveEnd, term);
  const holidays =
    input.holidays === undefined
      ? saved.blackouts
      : scheduleHolidays(input.holidays ?? []);
  const holidaysChanged =
    holidays.length !== saved.blackouts.length ||
    holidays.some(
      (h) =>
        !saved.blackouts.some(
          (b) => b.startsOn === h.startsOn && b.endsOn === h.endsOn,
        ),
    );

  return {
    rule,
    holidays,
    holidaysChanged,
    timesChanged,
    ruleChanged: patternChanged || startChanged || zoneChanged,
    /** Which days it meets, and in which zone. Publishing settles these. */
    daysChanged:
      patternChanged ||
      zoneChanged ||
      holidaysChanged ||
      effectiveStart !== saved.effectiveStart ||
      effectiveEnd !== saved.effectiveEnd,
    data: {
      effectiveStart,
      effectiveEnd,
      durationMinutes: timesChanged
        ? duration(start, end)
        : saved.durationMinutes,
      preferredVolunteerCount:
        input.preferredVolunteerCount ?? saved.preferredVolunteerCount,
    },
  };
}

/** The meetings of a new schedule in a published class. Only future ones count. */
export function planNewSchedule(
  slot: ReturnType<typeof prepareSchedule>,
  term: TermDates,
  termHolidays: Holiday[],
  now: Temporal.Instant,
) {
  const { rule } = slot;
  const today = now.toZonedDateTimeISO(rule.tzid).toPlainDate().toString();
  if (slot.effectiveStart && slot.effectiveStart < today)
    invalid("Choose today or a later start date for the new schedule.");
  // A schedule added partway through a term repeats from today, not from
  // whichever week the term began.
  const effectiveStart =
    slot.effectiveStart ?? (term.startDate < today ? today : undefined);
  const end = slot.effectiveEnd ?? term.endDate;
  const meetings = expandScheduleOccurrences(
    rule,
    effectiveStart ?? term.startDate,
    end,
    [...termHolidays, ...slot.holidays],
  )
    .map((date) => planMeeting(rule, date, slot.durationMinutes))
    .filter(
      ({ startAt }) => Temporal.Instant.compare(startAt.toInstant(), now) > 0,
    );
  if (!meetings.length)
    invalid(
      "The new schedule has no upcoming shifts. Check its days, dates and holidays.",
    );
  const dates = meetings.map(({ date }) => date.toString());
  return {
    slot: {
      ...slot,
      effectiveStart,
      rule: rule.type === "single" ? { ...rule, extraDates: dates } : rule,
    },
    meetings,
    dates,
  };
}

/** `shifts` are the schedule's live ones, in date order. */
export function scheduleStatus(
  { rule, endedFrom }: Pick<Schedule, "rule" | "endedFrom">,
  shifts: Pick<ShiftDB, "date" | "startAt" | "endAt">[],
  now: Temporal.Instant,
): ScheduleStatus {
  const describe = ({ date, startAt, endAt }: (typeof shifts)[number]) => ({
    date,
    start: localTime(startAt, rule.tzid).toString(),
    end: localTime(endAt, rule.tzid).toString(),
  });
  const upcoming = shifts
    .filter((s) => Temporal.Instant.compare(s.startAt, now) > 0)
    .map(describe);
  const [next] = upcoming;
  const last = shifts.at(-1);
  const today = now.toZonedDateTimeISO(rule.tzid).toPlainDate();
  return {
    next,
    later: upcoming.find(
      ({ start, end }) => start !== next?.start || end !== next?.end,
    ),
    shown: next ?? (last && describe(last)),
    upcomingDates: upcoming.map(({ date }) => date),
    dates: shifts.map(({ date }) => date),
    // Explicit dates already show where the schedule stops.
    until: endedFrom && rule.type !== "single" ? last?.date : undefined,
    ended: !last || last.date < today.toString(),
  };
}
