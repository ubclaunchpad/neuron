import { buildImageUrl } from "@/lib/build-image-url";
import type { PublicConfig } from "@/lib/public-config";
import type { SingleClass } from "@/models/class";
import type {
  ScheduleEditSchemaInput,
  ScheduleEditSchemaOutput,
  ScheduleRuleEditSchemaType,
} from "./schedule-form/schema";
import { LocationType } from "@/models/api/class";
import type { ClassEditSchemaInput } from "./schema";

export function classToFormValues(
  c: SingleClass | undefined,
  config: PublicConfig | null,
): ClassEditSchemaInput {
  return {
    name: c?.name ?? "",
    changeFrom: null,
    endedSchedules: [],
    description: c?.description ?? "",
    locationType: c?.locationType ?? LocationType.MeetingLink,
    location: c?.location ?? "",
    category: c?.category ?? "",
    subcategory: c?.subcategory ?? "",
    image: (config ? buildImageUrl(config, c?.image) : undefined) ?? null,
    levelRange:
      c?.lowerLevel && c?.upperLevel ? [c.lowerLevel, c.upperLevel] : null,
    schedules:
      c?.schedules.map((s) => ({
        id: s.id,
        localStartTime: s.localStartTime,
        localEndTime: s.localEndTime,
        tzid: s.tzid,
        volunteers: (s.volunteers ?? []).map((v) => ({
          id: v.id,
          label: `${v.name} ${v.lastName}`,
          email: v.email,
        })),
        preferredVolunteerCount: s.preferredVolunteerCount,
        instructors: s.instructors.map((i) => ({
          id: i.id,
          label: `${i.name} ${i.lastName}`,
          email: i.email,
        })),
        // A later last day can bring a stored date into range. Only the list
        // and review filter these dates down to actual meetings.
        rule: scheduleRuleToFormValues(s.rule),
        effectiveStart: s.effectiveStart,
        effectiveEnd: s.effectiveEnd,
        holidays: s.holidays,
      })) ?? [],
  };
}

/**
 * Flat rule shape used by the schedule form. Every field exists regardless of
 * `type` so switching the rule type keeps all inputs registered.
 */
export type ScheduleRuleFormValues = {
  type: ScheduleRuleEditSchemaType["type"];
  extraDates: string[];
  weekday: string;
  nth: string;
  interval: string;
};

export function scheduleRuleToFormValues(
  r: ScheduleRuleEditSchemaType,
): ScheduleRuleFormValues {
  return {
    type: r.type,
    extraDates: r.type === "single" ? r.extraDates : [],
    weekday: r.type !== "single" ? r.weekday : "",
    nth: r.type === "monthly" ? r.nth.toString() : "",
    interval: r.type === "weekly" ? r.interval.toString() : "",
  };
}

export function scheduleOutputToFormValues(
  schedule: ScheduleEditSchemaOutput,
): ScheduleEditSchemaInput {
  return { ...schedule, rule: scheduleRuleToFormValues(schedule.rule) };
}

/** `timeZone` is where the person adding the schedule is, usually the class's. */
export function buildEmptySchedule(timeZone: string): ScheduleEditSchemaInput {
  const emptyRule: ScheduleRuleFormValues = {
    type: "weekly",
    weekday: "",
    interval: "",
    nth: "",
    extraDates: [],
  };
  return {
    localStartTime: "",
    localEndTime: "",
    tzid: timeZone,
    volunteers: [],
    instructors: [],
    preferredVolunteerCount: "",
    holidays: [],
    rule: emptyRule,
  };
}
