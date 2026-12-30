import diff from "microdiff";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { isSameTimeZone } from "@/lib/time-zone";
import type { EndedSchedule } from "@/models/api/class";
import type { Meeting, SingleSchedule } from "@/models/schedule";
import { toMap } from "@/utils/arrayUtils";
import { diffArray, diffEntityArray } from "@/utils/formUtils";
import { dayLabel } from "../day-labels";
import {
  ScheduleEditSchema,
  type ScheduleEditSchemaInput,
  type ScheduleEditSchemaOutput,
} from "./schedule-form/schema";
import type { ClassEditSchemaInput, ClassEditSchemaOutput } from "./schema";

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

/** Only what changed is sent, since `undefined` means "leave it alone". */
const ifChanged = <T>(old: unknown, current: T) =>
  JSON.stringify(old) === JSON.stringify(current) ? undefined : current;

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
  const byId = toMap(saved);
  const { endedSchedules } = values;
  const endings = toMap(endedSchedules);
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
          rule: ifChanged(old.rule, s.rule),
          // Null clears a saved value.
          holidays: ifChanged(
            old.holidays?.length ? old.holidays : null,
            s.holidays.length ? s.holidays : null,
          ),
          preferredVolunteerCount: ifChanged(
            old.preferredVolunteerCount,
            s.preferredVolunteerCount,
          ),
          effectiveStart: ifChanged(
            old.effectiveStart ?? null,
            s.effectiveStart ?? null,
          ),
          effectiveEnd: ifChanged(
            old.effectiveEnd ?? null,
            s.effectiveEnd ?? null,
          ),
          localStartTime: retimed ? s.localStartTime : undefined,
          localEndTime: retimed ? s.localEndTime : undefined,
          timeAfter: retimed ? s.timeAfter : undefined,
          tzid: isSameTimeZone(old.tzid, s.tzid) ? undefined : s.tzid,
        };
      }),
  };
}

type Times = Pick<ScheduleEditSchemaInput, "localStartTime" | "localEndTime">;

const isSameTime = (a: Times, b: Times) =>
  !!a.localStartTime &&
  !!a.localEndTime &&
  clock(a.localStartTime) === clock(b.localStartTime) &&
  clock(a.localEndTime) === clock(b.localEndTime);

export const matchesMeeting = (values: Times, { start, end }: Meeting) =>
  isSameTime(values, { localStartTime: start, localEndTime: end });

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
  const sameTime = matchesMeeting(values, next);
  // Without a new time, a date only means keeping the current one past a
  // change that was already planned.
  if (sameTime && (!later || values.timeAfter !== dayBefore({ dates, later })))
    return undefined;
  return normalizeAfter(dates, values.timeAfter);
}

/** A cancellation can hide a time change without discarding it. The row,
 * editor and duplicate action must agree on which shifts are left. */
export function scheduleTimeEdit(
  saved: SingleSchedule,
  current: ScheduleEditSchemaInput,
  ending?: EndedSchedule,
) {
  const { next, later, dates = [] } = saved.upcoming ?? {};
  const kept = (date: string) =>
    !ending || (!!ending.after && date <= ending.after);
  const remaining = ending ? dates.filter(kept) : dates;
  const { localStartTime, localEndTime, timeAfter } = current;
  const same = isSameTime(current, saved);
  const visible =
    !!next &&
    (!same || !!timeAfter) &&
    remaining.some((date) => !timeAfter || date > timeAfter);
  const undo = {
    ...current,
    localStartTime: saved.localStartTime,
    localEndTime: saved.localEndTime,
    timeAfter: undefined,
  };
  let description;
  if (visible) {
    const time = formatTimeRange(localStartTime, localEndTime);
    description = !timeAfter
      ? `Moves all remaining shifts to ${time}`
      : same
        ? `Keeps ${time} after ${dayLabel(timeAfter)}`
        : `Moves shifts after ${dayLabel(timeAfter)} to ${time}`;
  }
  return {
    initial: visible ? current : undo,
    undo,
    upcoming: next && {
      next,
      later: later && kept(later.date) ? later : undefined,
      dates: remaining,
      until: saved.until,
    },
    description,
    // A staffing-only edit must leave the hidden time available for Undo.
    apply(edited: ScheduleEditSchemaInput) {
      return !visible && !edited.timeAfter && isSameTime(edited, saved)
        ? { ...edited, localStartTime, localEndTime, timeAfter }
        : edited;
    },
  };
}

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
  if (start && start >= today) return effectiveStart;
  // One that was cancelled before it ever met still counts from its start.
  const inWeek = meetsOn ?? start;
  if (rule.type !== "weekly" || !inWeek) return undefined;
  const interval = Number(rule.interval);
  const thisWeek = mondayOf(today);
  const weeks = thisWeek.until(mondayOf(inWeek)).days / 7;
  const wait = ((weeks % interval) + interval) % interval;
  if (!wait) return undefined;
  // Until the term loads, that Monday could be before it begins. A day the
  // original meets can't be.
  if (!start && inWeek >= today) return inWeek;
  return thisWeek.add({ weeks: wait }).toString();
}
