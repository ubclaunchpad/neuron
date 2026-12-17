import { RRuleTemporal } from "rrule-temporal";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { Weekday } from "@/models/api/schedule";
import type { ScheduleRule } from "@/models/schedule";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
export function buildScheduleRuleFromRRule(rruleString: string): ScheduleRule {
  const rule = new RRuleTemporal({ rruleString });
  const options = rule.options();

  // Build base schedule rule
  const baseScheduleRule = {
    tzid: NEURON_TIMEZONE,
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
