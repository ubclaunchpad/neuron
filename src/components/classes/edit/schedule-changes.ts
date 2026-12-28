import { Temporal } from "@/lib/temporal";
import { isSameTimeZone } from "@/lib/time-zone";
import { diffArray, diffEntityArray } from "@/utils/formUtils";
import { ScheduleEditSchema } from "./schedule-form/schema";
import type { ClassEditSchemaInput, ClassEditSchemaOutput } from "./schema";

// Field-array indexes move on insertion and removal. Compare parsed values
// against the matching ID, including numbers coerced from form strings.
export function scheduleChanges(
  initial: ClassEditSchemaInput,
  values: ClassEditSchemaOutput,
) {
  const normalize = ({
    id,
    ...s
  }: ClassEditSchemaOutput["schedules"][number]) => ({
    ...s,
    ...(id ? { id } : {}),
    localStartTime: Temporal.PlainTime.from(s.localStartTime).toString(),
    localEndTime: Temporal.PlainTime.from(s.localEndTime).toString(),
    holidays: [...s.holidays].sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    ),
    rule:
      s.rule.type === "single"
        ? { ...s.rule, extraDates: [...new Set(s.rule.extraDates)].sort() }
        : s.rule,
  });
  const saved = initial.schedules.map((s) => {
    const parsed = ScheduleEditSchema.safeParse(s);
    return parsed.success ? normalize(parsed.data) : s;
  });
  const { added, edited, deletedIds } = diffEntityArray(
    saved,
    values.schedules.map(normalize),
    "id",
  );
  const byId = new Map(saved.map((s) => [s.id, s]));
  const endedSchedules = values.endedSchedules ?? [];
  return {
    changeFrom: values.changeFrom ?? undefined,
    endedSchedules,
    deletedSchedules: deletedIds,
    addedSchedules: added.map(({ volunteers, instructors, ...schedule }) => ({
      ...schedule,
      volunteerUserIds: volunteers.map((v) => v.id),
      instructorUserIds: instructors.map((i) => i.id),
    })),
    updatedSchedules: edited
      .filter((s) => !endedSchedules.includes(s.id))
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
              : s.holidays,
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
          localStartTime:
            old.localStartTime === s.localStartTime
              ? undefined
              : s.localStartTime,
          localEndTime:
            old.localEndTime === s.localEndTime ? undefined : s.localEndTime,
          tzid: isSameTimeZone(old.tzid, s.tzid) ? undefined : s.tzid,
        };
      }),
  };
}

export function needsEffectiveDate(
  changes: ReturnType<typeof scheduleChanges>,
) {
  return (
    changes.addedSchedules.length > 0 ||
    changes.endedSchedules.length > 0 ||
    changes.updatedSchedules.some(
      (s) =>
        s.rule !== undefined ||
        s.localStartTime !== undefined ||
        s.localEndTime !== undefined ||
        s.tzid !== undefined ||
        s.effectiveEnd !== undefined,
    )
  );
}
