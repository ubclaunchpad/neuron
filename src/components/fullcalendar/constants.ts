export const FIRST_DAY_OF_WEEK = 0;

export const CalendarView = {
  List: "scheduleList",
  Month: "dayGridMonth",
  // Custom view: FullCalendar's own week can only start on firstDay.
  Week: "timeGridDays",
  Day: "timeGridDay",
} as const;

export type CalendarView = (typeof CalendarView)[keyof typeof CalendarView];
