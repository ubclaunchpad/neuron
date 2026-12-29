/** Convert a JS Date from an external boundary (pg-boss, Better Auth) to a native Temporal.Instant. */
export function jsDateToInstant(date: Date): Temporal.Instant {
  return date.toTemporalInstant();
}

/** Convert a native Temporal.Instant to a JS Date for an external boundary (pg-boss, Better Auth). */
export function instantToJSDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}
