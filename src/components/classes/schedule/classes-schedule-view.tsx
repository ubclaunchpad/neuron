"use client";

import { useCallback, useMemo } from "react";
import type { EventClickInfo } from "@fullcalendar/react";
import { CalendarView, FullCalendar } from "@/components/fullcalendar";
import { SCHEDULE_WEEK_START } from "@/components/classes/staffing/prototype-data";
import type {
  Assignments,
  AssignmentShift,
} from "@/components/classes/staffing/prototype-data";
import {
  assignedCount,
  staffingState,
  volunteersNeeded,
} from "@/lib/class-staffing";

const CALENDAR_VIEWS = {
  [CalendarView.Week]: { titleFormat: () => "Weekly schedule" },
  [CalendarView.Day]: { titleFormat: () => "Weekly schedule" },
};

type ClassesScheduleViewProps = {
  shifts: AssignmentShift[];
  matchingIds: Set<string>;
  /** Present when the user can manage volunteers. */
  assignments: Assignments | null;
  highlight: boolean;
  selectedShiftId: string | null;
  responsiveViews: { wide: string; narrow: string };
  onSelectShift: (shift: AssignmentShift) => void;
};

/** Weekly timetable of the term's classes with optional staffing emphasis. */
export function ClassesScheduleView({
  shifts,
  matchingIds,
  assignments,
  highlight,
  selectedShiftId,
  responsiveViews,
  onSelectShift,
}: ClassesScheduleViewProps) {
  const shiftsById = useMemo(
    () => new Map(shifts.map((shift) => [shift.id, shift])),
    [shifts],
  );
  const events = useMemo(
    () =>
      shifts.map((shift) => {
        const muted = matchingIds.has(shift.id)
          ? ""
          : "calendar-event-muted opacity-50 grayscale hover:opacity-90 focus-visible:opacity-100";
        const base = {
          id: shift.id,
          title: shift.name,
          start: shift.start,
          end: shift.end,
          className: muted,
        };
        if (!assignments) return base;

        const needed = volunteersNeeded(shift, assignments);
        const staffingLabel = `${assignedCount(shift, assignments)}/${shift.preferredCount} · ${needed ? `${needed} needed` : "Staffed"}`;
        if (!highlight) return { ...base, extendedProps: { staffingLabel } };

        const accentColor =
          staffingState(shift, assignments) === "staffed"
            ? "var(--color-emerald-500, #10b981)"
            : "var(--color-amber-500, #f59e0b)";
        return {
          ...base,
          color: `color-mix(in srgb, ${accentColor} 6%, var(--card))`,
          extendedProps: { accentColor, staffingLabel },
        };
      }),
    [shifts, matchingIds, assignments, highlight],
  );

  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      const shift = shiftsById.get(info.event.id);
      if (!shift) return;
      if (info.event.start) info.view.calendar.gotoDate(info.event.start);
      onSelectShift(shift);
    },
    [shiftsById, onSelectShift],
  );

  return (
    <FullCalendar
      initialView={CalendarView.Week}
      initialDate={SCHEDULE_WEEK_START}
      responsiveViews={responsiveViews}
      weekdayOnly
      nowIndicator={false}
      views={CALENDAR_VIEWS}
      selectedEventId={selectedShiftId}
      events={events}
      eventClick={handleEventClick}
    />
  );
}
