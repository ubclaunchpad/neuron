import { Temporal } from "./temporal";

export const DAYS_PER_WEEK = 7;

const MIN_DAY_COLUMN_WIDTH_PX = 140;
const WEEK_DAY_COUNTS = [DAYS_PER_WEEK, 5, 3, 2] as const;

/** How many days of the week view fit; it never shrinks to a single day. */
export function getWeekDayCount(gridWidth: number) {
  return (
    WEEK_DAY_COUNTS.find(
      (count) => gridWidth >= count * MIN_DAY_COLUMN_WIDTH_PX,
    ) ?? 2
  );
}

/** What the week view shows at this size, e.g. "Week" or "3 days". */
export function formatWeekLabel(dayCount: number) {
  return dayCount === DAYS_PER_WEEK ? "Week" : `${dayCount} days`;
}

/**
 * The run of days shown by the week view. A null `start` follows the default
 * alignment for `date`; navigating pins an explicit first day.
 */
export type ScheduleWindow = {
  /** Selected date this window belongs to; any other date discards it. */
  date: Temporal.PlainDate;
  start: Temporal.PlainDate | null;
  /** Day that must stay visible when columns are removed. */
  focus: Temporal.PlainDate;
  /** The wider window to restore once its columns fit again. */
  home: { start: Temporal.PlainDate | null; dayCount: number } | null;
};

export type ScheduleWindowState = {
  /** Null until the calendar is measured, when a full week is assumed. */
  dayCount: number | null;
  window: ScheduleWindow | null;
};

export function currentScheduleWindow(
  { window }: ScheduleWindowState,
  date: Temporal.PlainDate,
) {
  return window?.date.equals(date)
    ? window
    : { date, start: null, focus: date, home: null };
}

/**
 * Forgets the window once another date is selected, so returning to its date
 * later does not bring back an old focus.
 */
export function selectWindowDate(
  state: ScheduleWindowState,
  date: Temporal.PlainDate,
): ScheduleWindowState {
  return !state.window || state.window.date.equals(date)
    ? state
    : { ...state, window: null };
}

/** Full weeks start on `firstDay`; partial weeks start on the date itself. */
function alignWindowStart(
  date: Temporal.PlainDate,
  dayCount: number,
  firstDay: number,
) {
  if (dayCount < DAYS_PER_WEEK) return date;
  return date.subtract({ days: (date.dayOfWeek - firstDay + 7) % 7 });
}

export function getWindowStart(
  window: ScheduleWindow,
  dayCount: number,
  firstDay = 0,
) {
  return window.start ?? alignWindowStart(window.date, dayCount, firstDay);
}

export function isInWindow(
  start: Temporal.PlainDate,
  dayCount: number,
  date: Temporal.PlainDate,
) {
  const offset = start.until(date, { largestUnit: "days" }).days;
  return offset >= 0 && offset < dayCount;
}

/** Moves a window by the fewest days that make `focus` visible. */
function includeFocus(
  start: Temporal.PlainDate,
  dayCount: number,
  focus: Temporal.PlainDate,
) {
  if (isInWindow(start, dayCount, focus)) return start;
  return Temporal.PlainDate.compare(focus, start) < 0
    ? focus
    : focus.subtract({ days: dayCount - 1 });
}

export function resizeScheduleWindow(
  state: ScheduleWindowState,
  date: Temporal.PlainDate,
  dayCount: number,
  firstDay = 0,
): ScheduleWindowState {
  if (state.dayCount === dayCount) return state;
  const window = currentScheduleWindow(state, date);

  if (state.dayCount === null) {
    // The first measurement is the initial layout, not a resize to undo.
    const start = getWindowStart(window, dayCount, firstDay);
    return {
      dayCount,
      window: isInWindow(start, dayCount, window.focus)
        ? window
        : { ...window, start: includeFocus(start, dayCount, window.focus) },
    };
  }

  // Resizing always starts from the widest window, so the steps of the side
  // panel's transition cannot make it drift.
  const home = window.home ?? {
    start: window.start,
    dayCount: state.dayCount,
  };
  if (dayCount >= home.dayCount) {
    // The default alignment changes with the day count and can leave the focus.
    const start = getWindowStart(
      { ...window, start: home.start },
      dayCount,
      firstDay,
    );
    return {
      dayCount,
      window: {
        ...window,
        start: isInWindow(start, dayCount, window.focus)
          ? home.start
          : includeFocus(start, dayCount, window.focus),
        home: null,
      },
    };
  }
  const homeStart =
    home.start ?? alignWindowStart(date, home.dayCount, firstDay);
  return {
    dayCount,
    window: {
      ...window,
      start: includeFocus(homeStart, dayCount, window.focus),
      home,
    },
  };
}
