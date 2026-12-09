import { Temporal as PolyfillTemporal } from "@js-temporal/polyfill";

/**
 * Runtime-safe Temporal namespace for browser and shared code:
 * uses built-in `globalThis.Temporal` when available (Node 26, Chrome, Firefox)
 * and falls back to `@js-temporal/polyfill` on Safari.
 * Typed against `temporal-spec/global` so server and client share one type.
 */
export const Temporal: typeof globalThis.Temporal =
  typeof globalThis.Temporal !== "undefined"
    ? globalThis.Temporal
    : (PolyfillTemporal as unknown as typeof globalThis.Temporal);

export function instantToJSDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}

export function jsDateToInstant(date: Date): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime());
}
