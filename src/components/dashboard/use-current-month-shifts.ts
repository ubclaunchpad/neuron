import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { Temporal } from "@/lib/temporal";
import { useMemo } from "react";

/** The viewer's shifts for the local calendar month containing `now`. */
export function useCurrentMonthShifts(now: Temporal.Instant) {
  const range = useMemo(() => {
    const startOfMonth = now
      .toZonedDateTimeISO(Temporal.Now.timeZoneId())
      .with({ day: 1 })
      .startOfDay();
    const endOfMonth = startOfMonth
      .add({ months: 1 })
      .subtract({ milliseconds: 1 });
    return { start: startOfMonth.toInstant(), end: endOfMonth.toInstant() };
  }, [now]);

  return useShiftRange(range);
}
