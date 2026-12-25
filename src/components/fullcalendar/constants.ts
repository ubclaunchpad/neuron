export const FIRST_DAY_OF_WEEK = 0;

export const CalendarView = {
  List: "scheduleList",
  Month: "dayGridMonth",
  // Custom views: FullCalendar's own week and day cannot render extra days.
  Week: "timeGridDays",
  Day: "timeGridSingle",
} as const;

export type CalendarView = (typeof CalendarView)[keyof typeof CalendarView];
