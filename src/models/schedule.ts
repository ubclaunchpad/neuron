import type { ScheduleDB } from "@/server/db/schema";
import type { ScheduleType, Weekday } from "./api/schedule";
import { getEmbeddedUser, type User } from "./user";
import type { Volunteer } from "./volunteer";

export type WeeklyRule = {
  type: typeof ScheduleType.weekly;
  weekday: Weekday;
  interval: number;
  localStartTime: string;
  tzid: string;
};

export type MonthlyRule = {
  type: typeof ScheduleType.monthly;
  weekday: Weekday;
  nth: number;
  localStartTime: string;
  tzid: string;
};

export type SingleRule = {
  type: typeof ScheduleType.single;
  extraDates: string[];
  localStartTime: string;
  tzid: string;
};

export type ScheduleRule = WeeklyRule | MonthlyRule | SingleRule;

export type Schedule = {
  holidays?: { from: string; to: string }[];
  id: string;
  durationMinutes: number;
  window?: { label: string; ended: boolean; dates?: string[] };
  endedFrom?: string;
  effectiveStart?: string;
  effectiveEnd?: string;
  rule: ScheduleRule;
  instructors: User[];
  preferredVolunteerCount: number;
  volunteers: Volunteer[];
};

export function buildSchedule(
  scheduleDB: ScheduleDB & {
    blackouts?: { startsOn: string; endsOn: string }[];
  },
  rule: ScheduleRule,
  instructors: User[] = [],
  volunteers: Volunteer[] = [],
): Schedule {
  return {
    id: scheduleDB.id,
    holidays:
      scheduleDB.blackouts?.map((h) => ({ from: h.startsOn, to: h.endsOn })) ??
      [],
    durationMinutes: scheduleDB.durationMinutes,
    endedFrom: scheduleDB.endedFrom ?? undefined,
    effectiveStart: scheduleDB.effectiveStart ?? undefined,
    effectiveEnd: scheduleDB.effectiveEnd ?? undefined,
    volunteers: volunteers,
    preferredVolunteerCount: scheduleDB.preferredVolunteerCount,
    instructors: instructors,
    rule: rule,
  } as const;
}

function scheduleTimes(s: Schedule) {
  const localStartTime = s.rule.localStartTime;
  return {
    localStartTime,
    localEndTime: Temporal.PlainTime.from(localStartTime)
      .add({ minutes: s.durationMinutes })
      .toString(),
  };
}

export function getSingleSchedule(
  s: Schedule,
  { includeVolunteers }: { includeVolunteers: boolean },
) {
  const { tzid, ...restRule } = s.rule;

  return {
    id: s.id,
    holidays: s.holidays ?? [],
    ...scheduleTimes(s),
    tzid,
    window: s.window,
    endedFrom: s.endedFrom,
    effectiveStart: s.effectiveStart,
    effectiveEnd: s.effectiveEnd,
    rule: restRule,
    volunteers: includeVolunteers
      ? s.volunteers.map(getEmbeddedUser)
      : undefined,
    preferredVolunteerCount: s.preferredVolunteerCount,
    instructors: s.instructors.map(getEmbeddedUser),
  } as const;
}

// Cards display only live dates. Keep the stored rule on the detail response
// so the editor can distinguish a change from an untouched schedule.
export function getEmbeddedSchedule(s: Schedule) {
  const { tzid, localStartTime: _start, ...rule } = s.rule;
  return {
    id: s.id,
    ...scheduleTimes(s),
    tzid,
    period: s.window?.label,
    rule:
      rule.type === "single" && s.window?.dates
        ? { ...rule, extraDates: s.window.dates }
        : rule,
  } as const;
}

export type SingleSchedule = ReturnType<typeof getSingleSchedule>;
export type EmbeddedSchedule = ReturnType<typeof getEmbeddedSchedule>;
