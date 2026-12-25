import { SLOTS_PER_DAY } from "@/constants";
import {
  getDayRanges,
  setDayRange,
  type SlotRange,
} from "@/utils/availabilityUtils";

const DEFAULT_RANGE: SlotRange = { start: 18, end: 34 }; // 9:00 to 17:00
const HOUR = 2; // slots

/** Where the add button puts a new range: an hour after the last one, else an
 * hour before the first, else in a gap between ranges, else squeezed against
 * the day's edge. Touching ranges would merge, so a free slot is kept between
 * them. Undefined only when no range fits anywhere. */
export function nextRange(ranges: SlotRange[]): SlotRange | undefined {
  const first = ranges[0];
  const last = ranges.at(-1);
  if (!first || !last) return DEFAULT_RANGE;

  const start = last.end + HOUR;
  if (start < SLOTS_PER_DAY) {
    return { start, end: Math.min(start + HOUR, SLOTS_PER_DAY) };
  }
  const end = first.start - HOUR;
  if (end > 0) return { start: Math.max(end - HOUR, 0), end };

  for (const [i, range] of ranges.slice(0, -1).entries()) {
    const nextStart = ranges[i + 1]!.start;
    const gap = nextStart - range.end;
    // A slot of room on each side, and one for the range itself.
    if (gap >= 3) {
      const start = range.end + (gap > 2 * HOUR ? HOUR : 1);
      return { start, end: Math.min(start + HOUR, nextStart - 1) };
    }
  }

  if (last.end + 1 < SLOTS_PER_DAY) {
    return { start: last.end + 1, end: SLOTS_PER_DAY };
  }
  if (first.start - 1 > 0) return { start: 0, end: first.start - 1 };
  return undefined;
}

/** Starts a range at a new time. Starting at or past its end moves the end
 * along too, keeping the length where it fits before `limit`: the next
 * range, or the end of the day. */
export function moveStart(
  range: SlotRange,
  start: number,
  limit: number,
): SlotRange {
  if (start < range.end) return { ...range, start };
  return { start, end: Math.min(start + range.end - range.start, limit) };
}

export function setDayRanges(
  slots: string,
  day: number,
  ranges: SlotRange[],
): string {
  return ranges.reduce(
    (next, range) => setDayRange(next, day, range, true),
    setDayRange(slots, day, { start: 0, end: SLOTS_PER_DAY }, false),
  );
}

export function copyDay(slots: string, from: number, to: number[]): string {
  const ranges = getDayRanges(slots, from);
  return to.reduce((next, day) => setDayRanges(next, day, ranges), slots);
}
