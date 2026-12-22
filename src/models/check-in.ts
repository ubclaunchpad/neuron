import type { Temporal } from "@/lib/temporal";

// Minutes relative to the scheduled start. The end of the shift is exclusive.
export const CHECK_IN = { early: 15, lateAfter: 15, close: 30 } as const;

export function shiftTiming(
  start: Temporal.Instant,
  end: Temporal.Instant,
  now: Temporal.Instant,
) {
  const elapsed = now.epochMilliseconds - start.epochMilliseconds;
  const started = elapsed >= 0;
  const finished = now.epochMilliseconds >= end.epochMilliseconds;
  const soon = elapsed >= -60 * 60_000 && !started;
  const late = elapsed > CHECK_IN.lateAfter * 60_000;
  const closed = elapsed > CHECK_IN.close * 60_000;
  const untilOpen = -elapsed - CHECK_IN.early * 60_000;
  return {
    end,
    started,
    finished,
    soon,
    late,
    closed,
    elapsed,
    untilOpen,
    canCheckIn: untilOpen <= 0 && !closed && !finished,
  };
}
