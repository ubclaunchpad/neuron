// Below this width in px our calendar will switch to a day view
export const DAYVIEW_TRIGGER_WIDTH_PX = 600;
export const FIRST_DAY_OF_WEEK = 0;

export const CalendarView = {
  List: "scheduleList",
  Month: "dayGridMonth",
  Week: "timeGridWeek",
  Day: "timeGridDay",
} as const;

export type CalendarView = (typeof CalendarView)[keyof typeof CalendarView];

export function isOddDay(dow: number, firstDayOfWeek: number): boolean {
  return ((dow - firstDayOfWeek + 7) % 7) % 2 === 0;
}
