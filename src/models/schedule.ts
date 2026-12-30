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

export type Meeting = { date: string; start: string; end: string };

/**
 * What a published schedule's live shifts say about it. They hold its times. The
 * rule only says how often it meets.
 */
export type ScheduleStatus = {
  /** The next shift to start. */
  next?: Meeting;
  /** The first upcoming shift at a different time from the next one. */
  later?: Meeting;
  /** The next shift, or the last one once none are left. */
  shown?: Meeting;
  /** Days of the shifts still to start. */
  upcomingDates: string[];
  /** Days of all live shifts. */
  dates: string[];
  /** The last day, once the rest was cancelled. */
  until?: string;
  ended: boolean;
};

export type Schedule = {
  holidays?: { from: string; to: string }[];
  id: string;
  durationMinutes: number;
  /** Only published schedules have one. */
  status?: ScheduleStatus;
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
  if (s.status?.shown) {
    const { start, end } = s.status.shown;
    return { localStartTime: start, localEndTime: end };
  }
  const localStartTime = s.rule.localStartTime;
  return {
    localStartTime,
    localEndTime: Temporal.PlainTime.from(localStartTime)
      .add({ minutes: s.durationMinutes })
      .toString(),
  };
}

/** Explicit dates list the live shifts, unless none are left to list. */
function displayRule(s: Schedule) {
  const { tzid: _tzid, localStartTime: _start, ...rule } = s.rule;
  return rule.type === "single" && s.status?.dates.length
    ? { ...rule, extraDates: s.status.dates }
    : rule;
}

export function getSingleSchedule(
  s: Schedule,
  { includeVolunteers }: { includeVolunteers: boolean },
) {
  return {
    id: s.id,
    holidays: s.holidays ?? [],
    ...scheduleTimes(s),
    tzid: s.rule.tzid,
    upcoming: s.status && {
      next: s.status.next,
      later: s.status.later,
      dates: s.status.upcomingDates,
    },
    until: s.status?.until,
    ended: s.status?.ended ?? false,
    effectiveStart: s.effectiveStart,
    effectiveEnd: s.effectiveEnd,
    rule: displayRule(s),
    volunteers: includeVolunteers
      ? s.volunteers.map(getEmbeddedUser)
      : undefined,
    preferredVolunteerCount: s.preferredVolunteerCount,
    instructors: s.instructors.map(getEmbeddedUser),
  } as const;
}

export function getEmbeddedSchedule(s: Schedule) {
  return {
    id: s.id,
    ...scheduleTimes(s),
    tzid: s.rule.tzid,
    until: s.status?.until,
    rule: displayRule(s),
  } as const;
}

export type SingleSchedule = ReturnType<typeof getSingleSchedule>;
export type EmbeddedSchedule = ReturnType<typeof getEmbeddedSchedule>;
