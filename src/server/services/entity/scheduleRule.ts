import { RRuleTemporal } from "rrule-temporal";
import { NEURON_TIMEZONE } from "@/lib/constants";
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

  const baseScheduleRule = {
    tzid: scheduleTimeZone(rruleString),
    localStartTime: new Temporal.PlainTime(
      options.byHour?.[0] ?? 0,
      options.byMinute?.[0] ?? 0,
      options.bySecond?.[0] ?? 0,
    ).toString(),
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
          options.rDate?.map((date) => date.toPlainDate().toString()) ?? [],
        ...baseScheduleRule,
      };
    default:
      throw new NeuronError(
        "Unable to build ScheduleRule from RRule",
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
      );
  }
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

export function expandScheduleOccurrences(
  rule: ScheduleRule,
  startDate: string,
  endDate: string,
  blackouts: { startsOn: string; endsOn: string }[],
): Temporal.ZonedDateTime[] {
  // YEARLY is only the storage format for singles. Expanding it invents
  // anniversaries, and excluding DTSTART also removes an explicit first date.
  const occurrences =
    rule.type === "single"
      ? [...new Set(rule.extraDates)]
          .sort()
          .filter((date) => startDate <= date && date <= endDate)
          .map((date) => toTemporalZonedDateTime(date, rule))
      : buildRRuleFromScheduleRule(rule, {
          dtstart: toTemporalZonedDateTime(startDate, rule),
          until: toTemporalZonedDateTime(endDate, rule),
        }).all();

  return occurrences.filter((dt) => {
    const date = dt.toPlainDate().toString();
    return !blackouts.some((h) => h.startsOn <= date && date <= h.endsOn);
  });
}
