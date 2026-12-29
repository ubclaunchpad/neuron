import { formatDate, formatDateRange } from "@/lib/date-format";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { isSameTimeZone } from "@/lib/time-zone";
import type {
  CreateScheduleInput,
  UpdateScheduleInput,
} from "@/models/api/schedule";
import type { ScheduleDB, BlackoutDB } from "@/server/db/schema";
import type { Schedule, ScheduleRule } from "@/models/schedule";
import { buildScheduleRuleFromRRule } from "./scheduleRule";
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

function duration(start: Temporal.PlainTime, end: Temporal.PlainTime) {
  const minutes = start.until(end).total("minutes");
  if (minutes <= 0) invalid("End time must be after start time.");
  if (!Number.isInteger(minutes))
    invalid("Start and end times must be whole minutes.");
  return minutes;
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
  const rule = {
    ...(input.rule ?? oldRule),
    tzid,
    localStartTime: start.toString(),
  };
  const patternChanged = !samePattern(oldRule, rule);
  const startChanged = !start.equals(oldStart) || tzid !== oldRule.tzid;
  const timesChanged = startChanged || !end.equals(oldEnd);
  const replace = patternChanged || timesChanged;
  const effectiveStart =
    input.effectiveStart === undefined
      ? saved.effectiveStart
      : input.effectiveStart;
  const effectiveEnd =
    input.effectiveEnd === undefined ? saved.effectiveEnd : input.effectiveEnd;
  assertValidDateRange(effectiveStart, effectiveEnd, term);
  const holidays = input.holidays
    ? scheduleHolidays(input.holidays)
    : saved.blackouts;
  const addedHolidays = !input.holidays
    ? []
    : holidays.filter(
        (h) =>
          !saved.blackouts.some(
            (b) => b.startsOn === h.startsOn && b.endsOn === h.endsOn,
          ),
      );

  return {
    rule,
    holidays,
    addedHolidays,
    holidaysChanged:
      holidays.length !== saved.blackouts.length || addedHolidays.length > 0,
    patternChanged,
    ruleChanged: patternChanged || startChanged,
    replace,
    timingChanged:
      replace ||
      effectiveEnd !== saved.effectiveEnd ||
      effectiveStart !== saved.effectiveStart,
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

// The original bounds stay intact for audit. An exclusive stop can leave
// an empty window, including a replacement superseded before it ever ran.
export function scheduleWindow(
  slot: Schedule,
  term: TermDates,
  today: string,
  liveDates: string[],
) {
  const start = slot.effectiveStart ?? term.startDate;
  const end = slot.effectiveEnd ?? term.endDate;
  const dates = slot.rule.type === "single" ? liveDates : undefined;
  if (slot.endedFrom && !liveDates.length)
    return {
      ended: true,
      dates,
      label: `Ended · No shifts before ${formatDate(Temporal.PlainDate.from(slot.endedFrom))}`,
    };
  const through =
    slot.endedFrom && slot.endedFrom <= end
      ? Temporal.PlainDate.from(slot.endedFrom).subtract({ days: 1 }).toString()
      : end;
  const ended =
    through < today ||
    (!!slot.endedFrom && !liveDates.some((date) => date >= today));
  // An explicit schedule can accept more dates until its window closes.
  const status = ended
    ? "Ended"
    : dates && !dates.some((date) => date >= today)
      ? "No upcoming meetings"
      : start > today
        ? "Upcoming"
        : "Current";
  return {
    dates,
    ended,
    label: `${status} · ${formatDateRange(Temporal.PlainDate.from(start), Temporal.PlainDate.from(through))}`,
  };
}
