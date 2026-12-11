import { addDays, parseISO, set } from "date-fns";
import { AVAILABILITY_SLOTS } from "@/constants";
import {
  getSlotIndex,
  isSlotAvailable,
  isValidAvailabilityBitstring,
} from "@/utils/availabilityUtils";

import type {
  AssignmentVolunteer,
  AssignmentSchedule,
  AssignmentShift,
  Assignments,
  AvailabilityStatus,
} from "@/models/assignment";
export type {
  AssignmentVolunteer,
  AssignmentSchedule,
  AssignmentShift,
  Assignments,
  AvailabilityStatus,
} from "@/models/assignment";

// Use the same Monday-first, half-hour bitstring as volunteer profiles.
function availability(days: number[], from: number, to: number) {
  const bits = Array<string>(AVAILABILITY_SLOTS).fill("0");
  for (const day of days) {
    for (let slot = from * 2; slot < to * 2; slot++) {
      bits[getSlotIndex(day, slot)] = "1";
    }
  }
  return bits.join("");
}

export const PROTOTYPE_VOLUNTEERS: AssignmentVolunteer[] = [
  {
    id: "maya",
    preferredClassIds: ["gentle-movement", "brain-fitness"],
    name: "Maya Chen",
    email: "maya.chen@example.com",
    availability: availability([0, 1, 2, 3, 4], 8, 13),
  },
  {
    id: "james",
    preferredClassIds: ["brain-fitness", "fitness", "balance-strength"],
    name: "James Wilson",
    email: "james.wilson@example.com",
    availability: availability([0, 2, 4], 8, 17),
  },
  {
    id: "priya",
    preferredClassIds: ["community-choir", "art-conversation"],
    name: "Priya Sharma",
    email: "priya.sharma@example.com",
    availability: availability([0, 1, 2, 3, 4], 12, 18),
  },
  {
    id: "alex",
    preferredClassIds: ["dance", "coffee"],
    name: "Alex Rivera",
    email: "alex.rivera@example.com",
    availability: availability([0, 1, 2, 3, 4, 5], 8, 18),
  },
  {
    id: "sarah",
    preferredClassIds: ["chair-yoga", "art-conversation", "weekend-stretch"],
    name: "Sarah Thompson",
    email: "sarah.thompson@example.com",
    availability: availability([1, 3, 5], 9, 16),
  },
  {
    id: "daniel",
    preferredClassIds: ["gentle-movement", "balance-strength", "brain-fitness"],
    name: "Daniel Kim",
    email: "daniel.kim@example.com",
    availability: availability([0, 1, 2, 3, 4], 9, 12),
  },
  {
    id: "emma",
    preferredClassIds: [
      "creative-expression",
      "mindful-movement",
      "brain-fitness",
    ],
    name: "Emma Patel",
    email: "emma.patel@example.com",
    availability: availability([0, 2, 4], 10, 16),
  },
  {
    id: "oliver",
    preferredClassIds: ["chair-yoga", "weekend-stretch"],
    name: "Oliver Martin",
    email: "oliver.martin@example.com",
    availability: availability([1, 3, 5], 8, 18),
  },
  {
    id: "grace",
    name: "Grace Lee",
    email: "grace.lee@example.com",
    preferredClassIds: ["gentle-movement", "creative-expression"],
  },
  {
    id: "noah",
    preferredClassIds: ["mindful-movement", "brain-fitness"],
    name: "Noah Campbell",
    email: "noah.campbell@example.com",
    availability: availability([0, 1, 2, 3, 4], 14, 18),
  },
];

export function initialAssignments(
  schedules: AssignmentSchedule[],
): Assignments {
  return Object.fromEntries(
    schedules.map((schedule) => [
      schedule.scheduleId,
      [...schedule.volunteerIds],
    ]),
  );
}

// FullCalendar needs dates to position events. This fixed Sunday is only a
// coordinate system for the recurring timetable; it is never shown in the UI.
export const SCHEDULE_WEEK_START = "2027-01-10";

export function scheduleShifts(
  schedules: AssignmentSchedule[],
): AssignmentShift[] {
  const week = parseISO(SCHEDULE_WEEK_START);
  return schedules.map((schedule) => {
    const start = set(addDays(week, schedule.day), {
      hours: schedule.hour,
      minutes: schedule.minute ?? 0,
      seconds: 0,
      milliseconds: 0,
    });
    return {
      ...schedule,
      start,
      end: new Date(start.getTime() + schedule.duration * 60_000),
    };
  });
}

export function prefersClass(volunteer: AssignmentVolunteer, classId: string) {
  return volunteer.preferredClassIds.includes(classId);
}

export function volunteerAvailability(
  volunteer: AssignmentVolunteer,
  shift: AssignmentShift,
): AvailabilityStatus {
  if (
    !volunteer.availability ||
    !isValidAvailabilityBitstring(volunteer.availability)
  )
    return "unknown";
  // Every half-hour touched by the shift must be available, including partial slots.
  const slot = new Date(shift.start);
  slot.setMinutes(Math.floor(slot.getMinutes() / 30) * 30, 0, 0);
  while (slot < shift.end) {
    const day = (slot.getDay() + 6) % 7;
    const time = slot.getHours() * 2 + Math.floor(slot.getMinutes() / 30);
    if (!isSlotAvailable(volunteer.availability, day, time))
      return "unavailable";
    slot.setTime(slot.getTime() + 30 * 60_000);
  }
  return "available";
}

export function conflictingShift(
  volunteerId: string,
  shift: AssignmentShift,
  shifts: AssignmentShift[],
  assignments: Assignments,
) {
  return shifts.find(
    (other) =>
      other.scheduleId !== shift.scheduleId &&
      other.start < shift.end &&
      other.end > shift.start &&
      assignments[other.scheduleId]?.includes(volunteerId),
  );
}
