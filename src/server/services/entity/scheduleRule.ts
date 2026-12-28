import { RRuleTemporal } from "rrule-temporal";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatDate, formatTime } from "@/lib/date-format";
import { timeZoneLabel } from "@/lib/time-zone";
import type { Weekday } from "@/models/api/schedule";
import type { ScheduleRule } from "@/models/schedule";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";

/** Only the zone, without parsing every date in the rule. */
export function scheduleTimeZone(rruleString: string): string {
  return /TZID=([^:;\s]+)/.exec(rruleString)?.[1] ?? NEURON_TIMEZONE;
}

export function buildScheduleRuleFromRRule(rruleString: string): ScheduleRule {
  const rule = new RRuleTemporal({ rruleString });
  const options = rule.options();

  const startTime = new Temporal.PlainTime(
    options.byHour?.[0] ?? 0,
    options.byMinute?.[0] ?? 0,
    options.bySecond?.[0] ?? 0,
  );
  const baseScheduleRule = {
    tzid: scheduleTimeZone(rruleString),
    localStartTime: startTime.toString(),
  };

  switch (options.freq) {
    case "WEEKLY":
      return {
        type: "weekly",
        weekday: (options.byDay?.[0] ?? "SU") as Weekday,
        interval: options.interval ?? 1,
        ...baseScheduleRule,
      };
    case "MONTHLY":
      return {
        type: "monthly",
        weekday: (options.byDay?.[0] ?? "SU") as Weekday,
        nth: options.bySetPos?.[0] ?? 1,
        ...baseScheduleRule,
      };
    case "YEARLY":
      return {
        type: "single",
        extraDates:
          options.rDate?.map((date) => plannedDate(date, startTime)) ?? [],
        ...baseScheduleRule,
      };
    default:
      throw new NeuronError(
        "Unable to build ScheduleRule from RRule",
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
      );
  }
}

/**
 * RDATE stores an instant, so a zone rule changed since can put a late or early
 * class on the wrong side of midnight. The start time shows which day was meant:
 * 11:30 PM read back as 12:30 AM belongs to the day before.
 */
function plannedDate(
  stored: Temporal.ZonedDateTime,
  startTime: Temporal.PlainTime,
): string {
  const drift = startTime.until(stored.toPlainTime()).total("days");
  return stored
    .toPlainDate()
    .add({ days: Math.round(drift) })
    .toString();
}

export function buildRRuleFromScheduleRule(
  rule: ScheduleRule,
  bounds?: { dtstart: Temporal.ZonedDateTime; until: Temporal.ZonedDateTime },
): RRuleTemporal {
  // Build base RRule parameters
  const { hour, minute, second } = Temporal.PlainTime.from(rule.localStartTime);
  const baseRRuleParams = {
    // Stored rules use a placeholder. Publication supplies the actual date range.
    dtstart:
      bounds?.dtstart ??
      Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO("UTC"),
    until: bounds?.until,
    byHour: [hour],
    byMinute: [minute],
    bySecond: [second],
    tzid: rule.tzid,
  };

  switch (rule.type) {
    case "weekly":
      return new RRuleTemporal({
        ...baseRRuleParams,
        freq: "WEEKLY",
        byDay: [rule.weekday],
        interval: rule.interval,
      });
    case "monthly":
      return new RRuleTemporal({
        ...baseRRuleParams,
        freq: "MONTHLY",
        byDay: [rule.weekday],
        bySetPos: [rule.nth],
      });
    case "single":
      return new RRuleTemporal({
        ...baseRRuleParams,
        freq: "YEARLY",
        count: rule.extraDates.length,
        rDate: rule.extraDates.map((date) =>
          toTemporalZonedDateTime(date, rule),
        ),
      });
  }
}

function toTemporalZonedDateTime(
  date: string,
  rule: ScheduleRule,
): Temporal.ZonedDateTime {
  return Temporal.PlainDate.from(date).toZonedDateTime({
    timeZone: rule.tzid,
    plainTime: Temporal.PlainTime.from(rule.localStartTime),
  });
}

/** When a meeting starts and ends, at the wall times its schedule plans. */
export interface Meeting {
  date: Temporal.PlainDate;
  startAt: Temporal.ZonedDateTime;
  endAt: Temporal.ZonedDateTime;
}

/** Throws for a time that a clock change skips or repeats that day. */
export function planMeeting(
  rule: ScheduleRule,
  date: Temporal.PlainDate,
  minutes: number,
): Meeting {
  const start = date.toPlainDateTime(rule.localStartTime);
  return {
    date,
    startAt: unambiguous(start, rule.tzid),
    endAt: unambiguous(start.add({ minutes }), rule.tzid),
  };
}

function unambiguous(
  wall: Temporal.PlainDateTime,
  timeZone: string,
): Temporal.ZonedDateTime {
  const earlier = wall.toZonedDateTime(timeZone, { disambiguation: "earlier" });
  const later = wall.toZonedDateTime(timeZone, { disambiguation: "later" });
  if (earlier.equals(later)) return earlier;
  const time = formatTime(wall.toZonedDateTime("UTC").toInstant(), {
    timeZone: "UTC",
  });
  throw new NeuronError(
    `The clocks change on ${formatDate(wall.toPlainDate())}, so ${time} ${timeZoneLabel(timeZone)} ${earlier.toPlainDateTime().equals(wall) ? "happens twice" : "doesn't exist"} that day. Choose another time, or add a holiday to skip that day.`,
    NeuronErrorCodes.BAD_REQUEST,
  );
}

/**
 * The days a schedule meets. They stay dates until `planMeeting` checks the time:
 * converting one with a skipped time could move it to the next day.
 */
export function expandScheduleOccurrences(
  rule: ScheduleRule,
  startDate: string,
  endDate: string,
  blackouts: { startsOn: string; endsOn: string }[],
): Temporal.PlainDate[] {
  // Dates are worked out in UTC. In the schedule's zone, the library drops a
  // meeting whose time a clock change skips.
  const calendarRule = { ...rule, tzid: "UTC" };
  // YEARLY is only the storage format for singles. Expanding it invents
  // anniversaries, and excluding DTSTART also removes an explicit first date.
  const dates =
    rule.type === "single"
      ? [...new Set(rule.extraDates)]
          .sort()
          .filter((date) => startDate <= date && date <= endDate)
      : buildRRuleFromScheduleRule(calendarRule, {
          dtstart: toTemporalZonedDateTime(startDate, calendarRule),
          until: toTemporalZonedDateTime(endDate, calendarRule),
        })
          .all()
          .map((dt) => dt.toPlainDate().toString());

  return dates
    .filter(
      (date) => !blackouts.some((h) => h.startsOn <= date && date <= h.endsOn),
    )
    .map((date) => Temporal.PlainDate.from(date));
}
