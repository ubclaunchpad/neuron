import { Temporal as PolyfillTemporal } from "temporal-polyfill";

/**
 * Runtime-safe Temporal namespace for browser and shared code:
 * uses built-in `globalThis.Temporal` when available (Node 26, Chrome, Firefox)
 * and falls back to `temporal-polyfill` on Safari.
 * Typed against `temporal-spec/global` so server and client share one type.
 */
export const Temporal: typeof globalThis.Temporal =
  typeof globalThis.Temporal !== "undefined"
    ? globalThis.Temporal
    : PolyfillTemporal;
