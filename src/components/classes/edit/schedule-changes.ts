import diff from "microdiff";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { isSameTimeZone } from "@/lib/time-zone";
import type { Meeting, SingleSchedule } from "@/models/schedule";
import { dayLabel } from "../day-labels";
import { diffArray, diffEntityArray } from "@/utils/formUtils";
import {
  ScheduleEditSchema,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
} from "./schedule-form/schema";
import type { ClassEditSchemaInput, ClassEditSchemaOutput } from "./schema";

export type EndedSchedule = ClassEditSchemaOutput["endedSchedules"][number];

const clock = (time: string) => Temporal.PlainTime.from(time).toString();

// Field-array indexes move on insertion and removal. Compare parsed values
// against the matching ID, including numbers coerced from form strings.
function normalize({ id, ...s }: ScheduleEditSchemaOutput) {
  return {
    ...s,
    ...(id ? { id } : {}),
    localStartTime: clock(s.localStartTime),
    localEndTime: clock(s.localEndTime),
    holidays: [...s.holidays].sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    ),
    rule:
      s.rule.type === "single"
        ? { ...s.rule, extraDates: [...new Set(s.rule.extraDates)].sort() }
        : s.rule,
  };
}

function normalizeInput(s: ScheduleEditSchemaInput) {
  const parsed = ScheduleEditSchema.safeParse(s);
  return parsed.success ? normalize(parsed.data) : s;
}

export const isScheduleEdited = (
  saved: ScheduleEditSchemaInput,
  current: ScheduleEditSchemaInput,
) => diff(normalizeInput(saved), normalizeInput(current)).length > 0;

export function scheduleChanges(
  initial: ClassEditSchemaInput,
  values: ClassEditSchemaOutput,
) {
  const saved = initial.schedules.map(normalizeInput);
  const { added, edited, deletedIds } = diffEntityArray(
    saved,
    values.schedules.map(normalize),
    "id",
  );
  const byId = new Map(saved.map((s) => [s.id, s]));
  const { endedSchedules } = values;
  const endings = new Map(endedSchedules.map((s) => [s.id, s]));
  return {
    endedSchedules,
    deletedSchedules: deletedIds,
    addedSchedules: added.map(
      ({ volunteers, instructors, timeAfter: _timeAfter, ...schedule }) => ({
        ...schedule,
        volunteerUserIds: volunteers.map((v) => v.id),
        instructorUserIds: instructors.map((i) => i.id),
      }),
    ),
    updatedSchedules: edited
      // Nothing is left to edit once every remaining shift is cancelled.
      .filter((s) => !endings.has(s.id) || endings.get(s.id)?.after)
      .map((s) => {
        const old = byId.get(s.id)!;
        const volunteers = diffArray(
          old.volunteers.map((v) => v.id),
          s.volunteers.map((v) => v.id),
        );
        const instructors = diffArray(
          old.instructors.map((i) => i.id),
          s.instructors.map((i) => i.id),
        );
        const retimed =
          old.localStartTime !== s.localStartTime ||
          old.localEndTime !== s.localEndTime ||
          !!s.timeAfter;
        return {
          id: s.id,
          addedVolunteerUserIds: volunteers.added,
          removedVolunteerUserIds: volunteers.deleted,
          addedInstructorUserIds: instructors.added,
          removedInstructorUserIds: instructors.deleted,
          rule:
            JSON.stringify(old.rule) === JSON.stringify(s.rule)
              ? undefined
              : s.rule,
          holidays:
            JSON.stringify(old.holidays) === JSON.stringify(s.holidays)
              ? undefined
              : s.holidays.length
                ? s.holidays
                : null,
          preferredVolunteerCount:
            old.preferredVolunteerCount === s.preferredVolunteerCount
              ? undefined
              : s.preferredVolunteerCount,
          effectiveStart:
            old.effectiveStart === s.effectiveStart
              ? undefined
              : (s.effectiveStart ?? null),
          effectiveEnd:
            old.effectiveEnd === s.effectiveEnd
              ? undefined
              : (s.effectiveEnd ?? null),
          localStartTime: retimed ? s.localStartTime : undefined,
          localEndTime: retimed ? s.localEndTime : undefined,
          timeAfter: retimed ? s.timeAfter : undefined,
          tzid: isSameTimeZone(old.tzid, s.tzid) ? undefined : s.tzid,
        };
      }),
  };
}

type Times = Pick<ScheduleEditSchemaInput, "localStartTime" | "localEndTime">;

export const isSameTime = (a: Times, b: Times) =>
  !!a.localStartTime &&
  !!a.localEndTime &&
  clock(a.localStartTime) === clock(b.localStartTime) &&
  clock(a.localEndTime) === clock(b.localEndTime);

/** What a published schedule has coming up. Its time is all that can change. */
export type UpcomingMeetings = {
  next: Meeting;
  /** The first upcoming shift that runs at another time. */
  later?: Meeting;
  /** Days of the shifts still to start, in order. */
  dates: string[];
  today: string;
  /** The last day, if the rest was cancelled. */
  until?: string;
};

/** The day to start from so that a planned change never takes effect. */
export const dayBefore = ({
  dates,
  later,
}: Pick<UpcomingMeetings, "dates" | "later">) =>
  later && dates.filter((date) => date < later.date).at(-1);

/** A date before the next shift leaves nothing out, which is what empty means. */
export const normalizeAfter = (dates: string[], after?: string | null) =>
  after && dates[0] && after >= dates[0] ? after : undefined;

/** The last day to leave alone when moving a schedule's shifts, if any. */
export function settleTimeAfter(
  { next, later, dates }: Omit<UpcomingMeetings, "today">,
  values: Times & Pick<ScheduleEditSchemaInput, "timeAfter">,
) {
  const sameTime = isSameTime(values, {
    localStartTime: next.start,
    localEndTime: next.end,
  });
  // Without a new time, a date only means keeping the current one past a
  // change that was already planned.
  if (sameTime && (!later || values.timeAfter !== dayBefore({ dates, later })))
    return undefined;
  return normalizeAfter(dates, values.timeAfter);
}

export const withTimeOf = (
  { localStartTime, localEndTime, timeAfter }: ScheduleEditSchemaInput,
  schedule: ScheduleEditSchemaInput,
) => ({ ...schedule, localStartTime, localEndTime, timeAfter });

/**
 * What a published schedule's form opens with. Leaves out a new time whose
 * shifts are all being cancelled instead.
 */
export const withLiveTime = (
  saved: SingleSchedule,
  original: ScheduleEditSchemaInput,
  current: ScheduleEditSchemaInput,
  ending?: EndedSchedule,
) =>
  describeTimeChange(saved, current, ending)
    ? current
    : withTimeOf(original, current);

/**
 * Keeps a time the form left out, unless it set another one, so that undoing
 * the cancellation brings it back.
 */
export const keepHiddenTime = (
  current: ScheduleEditSchemaInput,
  opened: ScheduleEditSchemaInput,
  edited: ScheduleEditSchemaInput,
) =>
  opened !== current && isSameTime(edited, opened) && !edited.timeAfter
    ? withTimeOf(current, edited)
    : edited;

const mondayOf = (date: string) => {
  const day = Temporal.PlainDate.from(date);
  return day.subtract({ days: day.dayOfWeek - 1 });
};

/**
 * The start date for a copy of a published schedule. Shifts can't be added in
 * the past and a new schedule counts its weeks from the day it starts, so a copy
 * may have to wait for a week that the original meets in. It starts on the
 * Monday, which leaves the copy free to meet on any day of that week.
 */
export function startOfCopy(
  { effectiveStart, rule }: ScheduleEditSchemaInput,
  {
    meetsOn,
    termStart,
    today,
  }: { meetsOn?: string; termStart?: string; today: string },
) {
  const start = effectiveStart ?? termStart;
  if (!start || start >= today) return effectiveStart;
  if (rule.type !== "weekly" || !meetsOn) return undefined;
  const interval = Number(rule.interval);
  const thisWeek = mondayOf(today);
  const weeks = thisWeek.until(mondayOf(meetsOn)).days / 7;
  const wait = ((weeks % interval) + interval) % interval;
  return wait ? thisWeek.add({ weeks: wait }).toString() : undefined;
}

/** What an unsaved time change does to a published schedule, if anything. */
export function describeTimeChange(
  saved: SingleSchedule,
  current: ScheduleEditSchemaInput,
  ending?: EndedSchedule,
) {
  const { next, dates = [] } = saved.upcoming ?? {};
  if (!next || (ending && !ending.after)) return undefined;
  const same = isSameTime(current, saved);
  const { timeAfter } = current;
  if (same && !timeAfter) return undefined;
  // An unsaved cancellation can cover every shift that would have moved.
  const first = dates.find((date) => !timeAfter || date > timeAfter);
  if (!first || (ending?.after && first > ending.after)) return undefined;
  const time = formatTimeRange(current.localStartTime, current.localEndTime);
  if (!timeAfter) return `Moves all remaining shifts to ${time}`;
  return same
    ? `Keeps ${time} after ${dayLabel(timeAfter)}`
    : `Moves shifts after ${dayLabel(timeAfter)} to ${time}`;
}
