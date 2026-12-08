import { NEURON_TIMEZONE } from "@/lib/constants";

/** Convert a JS Date from an external boundary (pg-boss, Better Auth) to a native Temporal.Instant. */
export function jsDateToInstant(date: Date): Temporal.Instant {
  return date.toTemporalInstant();
}

/** Convert a native Temporal.Instant to a JS Date for an external boundary (pg-boss, Better Auth). */
export function instantToJSDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}

/** e.g. "March 21, 2026" */
export function formatDate(instant: Temporal.Instant): string {
  return instant.toLocaleString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: NEURON_TIMEZONE,
  });
}

/** e.g. "2:30 p.m." */
export function formatTime(instant: Temporal.Instant): string {
  return instant.toLocaleString("en-CA", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: NEURON_TIMEZONE,
  });
}
