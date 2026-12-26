import { NEURON_TIMEZONE } from "@/lib/constants";
import type { Temporal } from "@/lib/temporal";

/**
 * Yesterday to the end of tomorrow's month, so that shifts still in progress and
 * check-ins coming up within 12 hours are included on either side of the 1st.
 */
export function getDashboardShiftRange(now: Temporal.Instant) {
  const today = now.toZonedDateTimeISO(NEURON_TIMEZONE).startOfDay();
  const nextMonth = today.add({ days: 1 }).with({ day: 1 }).add({ months: 1 });
  return {
    start: today.subtract({ days: 1 }).toInstant(),
    end: nextMonth.toInstant().subtract({ milliseconds: 1 }),
  };
}
