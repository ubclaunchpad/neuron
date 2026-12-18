import { parseISO } from "date-fns";
import { formatScheduleRecurrence } from "@/lib/schedule-fmt";
import type { SingleClass } from "@/models/class";
import type { SingleSchedule } from "@/models/schedule";
import type { Weekday } from "@/models/api/schedule";
import type { AssignmentSchedule } from "@/models/assignment";

const WEEKDAYS: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Project schedule definitions onto weekdays without expanding dated occurrences. */
type ScheduleSource = Pick<
  SingleSchedule,
  | "id"
  | "localStartTime"
  | "localEndTime"
  | "rule"
  | "preferredVolunteerCount"
  | "instructors"
> &
  Partial<Pick<SingleSchedule, "tzid" | "effectiveStart" | "effectiveEnd">> & {
    volunteers?: SingleSchedule["volunteers"];
  };

type ClassSource = Pick<
  SingleClass,
  "id" | "name" | "category" | "location" | "locationType"
> & { schedules: ScheduleSource[] };

export function buildAssignmentSchedules(
  classes: ClassSource[],
): AssignmentSchedule[] {
  return classes
    .flatMap((cls) =>
      cls.schedules.flatMap((schedule) => {
        const { rule } = schedule;
        const days =
          rule.type === "single"
            ? [
                ...new Set(
                  rule.extraDates.map((date) => parseISO(date).getDay()),
                ),
              ]
            : [WEEKDAYS.indexOf(rule.weekday)];
        const [hour = 0, minute = 0] = schedule.localStartTime
          .split(":")
          .map(Number);
        const [endHour = 0, endMinute = 0] = schedule.localEndTime
          .split(":")
          .map(Number);
        const duration =
          (endHour * 60 + endMinute - hour * 60 - minute + 1440) % 1440 || 1440;

        return days.map((day) => ({
          id: days.length === 1 ? schedule.id : `${schedule.id}-${day}`,
          scheduleId: schedule.id,
          classId: cls.id,
          name: cls.name,
          day,
          hour,
          minute,
          duration,
          preferredCount: schedule.preferredVolunteerCount,
          instructor:
            schedule.instructors
              .map((person) => `${person.name} ${person.lastName}`)
              .join(", ") || "No instructors assigned",
          location:
            cls.locationType === "MeetingLink" ||
            cls.category.startsWith("Online")
              ? "Online"
              : (cls.location ?? "Location not specified"),
          recurrenceLabel: formatScheduleRecurrence(rule),
          volunteerIds: schedule.volunteers?.map((person) => person.id) ?? [],
        }));
      }),
    )
    .sort(
      (a, b) =>
        a.day - b.day ||
        a.hour - b.hour ||
        (a.minute ?? 0) - (b.minute ?? 0) ||
        a.name.localeCompare(b.name),
    );
}
