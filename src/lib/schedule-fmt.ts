import type { ScheduleType, Weekday } from "@/models/api/schedule";
import { Temporal } from "./temporal";

type ListSeparators = {
  sep: string; // between items except the last two
  final?: string; // between the last two items
};

interface TimeRangeFormatOptions {
  meridiemSeparator?: string;
  rangeSeparator?: string;
}

function toPlainTime(time: Date | string): Temporal.PlainTime {
  return typeof time === "string"
    ? Temporal.PlainTime.from(time)
    : new Temporal.PlainTime(time.getHours(), time.getMinutes());
}

function clockParts(time: Temporal.PlainTime) {
  const minute = String(time.minute).padStart(2, "0");
  return {
    hour: time.hour % 12 || 12,
    minute,
    // "9" or "9:30"
    short: `${time.hour % 12 || 12}${time.minute ? `:${minute}` : ""}`,
    meridiem: time.hour < 12 ? "AM" : "PM",
  };
}

/** e.g. "9:00 AM" */
export function formatClockTime(time: Date | string): string {
  const { hour, minute, meridiem } = clockParts(toPlainTime(time));
  return `${hour}:${minute} ${meridiem}`;
}

/**
 * e.g. "9–10:30AM" or "11AM–1PM". Takes two dates or two times, because a date
 * and a time cannot be compared.
 */
export function formatTimeRange(
  start: Date,
  end: Date,
  options?: TimeRangeFormatOptions,
): string;
export function formatTimeRange(
  start: string,
  end: string,
  options?: TimeRangeFormatOptions,
): string;
export function formatTimeRange(
  start: Date | string,
  end: Date | string,
  { rangeSeparator = "–", meridiemSeparator = "" }: TimeRangeFormatOptions = {},
): string {
  // "09:00" and "09:00:00" are the same time. Dates also carry their day.
  const isSameTime =
    typeof start === "string" && typeof end === "string"
      ? toPlainTime(start).equals(toPlainTime(end))
      : start.valueOf() === end.valueOf();
  if (isSameTime) return formatClockTime(start);

  const from = clockParts(toPlainTime(start));
  const to = clockParts(toPlainTime(end));
  const fromMeridiem =
    from.meridiem === to.meridiem ? "" : `${meridiemSeparator}${from.meridiem}`;
  return `${from.short}${fromMeridiem}${rangeSeparator}${to.short}${meridiemSeparator}${to.meridiem}`;
}

export function joinWithSeparators(
  items: string[],
  { sep, final = sep }: ListSeparators,
): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(sep)}${final}${items.at(-1)}`;
}

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Groups ISO dates by month, e.g. "Sep 21, 28, Oct 5". */
export function formatCompressedDateList(dates: string[]): string {
  const daysByMonth = new Map<string, string[]>();
  for (const iso of [...new Set(dates)].sort()) {
    const date = Temporal.PlainDate.from(iso);
    const month = date.toPlainYearMonth().toString();
    const days = daysByMonth.get(month);
    if (days) days.push(String(date.day));
    else
      daysByMonth.set(month, [`${MONTH_LABELS[date.month - 1]} ${date.day}`]);
  }
  return [...daysByMonth.values()].flat().join(", ");
}

const WEEKDAY_LABELS: Record<Weekday, string> = {
  SU: "Sunday",
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
};

const NTH_LABELS: Record<number, string> = {
  [-1]: "last",
  1: "1st",
  2: "2nd",
  3: "3rd",
  4: "4th",
  5: "5th",
};

type Recurrence =
  | {
      type: typeof ScheduleType.weekly;
      weekday: Weekday;
      interval: number;
    }
  | { type: typeof ScheduleType.monthly; weekday: Weekday; nth: number }
  | { type: typeof ScheduleType.single; extraDates: string[] };

/** e.g. "Mondays weekly, 8–9AM" */
export function formatScheduleLabel(
  rule: Recurrence,
  start: string | Temporal.PlainTime,
  end: string | Temporal.PlainTime,
): string {
  return `${formatScheduleRecurrence(rule, { style: "short" })}, ${formatTimeRange(start.toString(), end.toString())}`;
}

export function formatScheduleRecurrence(
  rule: Recurrence,
  { style = "long" }: { style?: "short" | "long" } = {},
): string {
  switch (rule.type) {
    case "weekly": {
      const weekday = weekdayLabel(rule.weekday);
      // Form values can briefly contain numeric strings before schema parsing.
      const interval = Number(rule.interval);
      if (interval === 1)
        return style === "short"
          ? `${weekday}s weekly`
          : `Weekly on ${weekday}s`;
      if (interval === 2)
        return style === "short"
          ? `${weekday}s bi-weekly`
          : `Every other week on ${weekday}`;
      return `Every ${interval} weeks on ${weekday}`;
    }
    case "monthly": {
      const weekday = weekdayLabel(rule.weekday);
      return style === "short"
        ? `${NTH_LABELS[rule.nth]} ${weekday} monthly`
        : `Monthly on the ${NTH_LABELS[rule.nth]} ${weekday}`;
    }
    case "single": {
      if (rule.extraDates.length === 0)
        return style === "short" ? "No dates" : "No dates specified";
      const dates = formatCompressedDateList(rule.extraDates);
      return style === "short" ? dates : `On ${dates}`;
    }
  }
}

/** e.g. "Monday" */
export function weekdayLabel(weekday: Weekday): string {
  return WEEKDAY_LABELS[weekday];
}

export function getFrequencyLabel(rule: Recurrence) {
  switch (rule.type) {
    case "weekly":
      if (rule.interval === 1) return "Weekly";
      if (rule.interval === 2) return "Bi-weekly";
      return `Every ${rule.interval} weeks`;
    case "monthly":
      return "Monthly";
    case "single":
      return "";
  }
}
