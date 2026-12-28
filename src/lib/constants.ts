/**
 * The program's scheduling zone. Weekly availability and the program's "today" are
 * local to it, whoever is looking at them. A class's wall times are in its
 * schedule's own `tzid`, and term and holiday dates apply to its local dates. Showing a moment to someone uses their display zone:
 * `useDisplayTimeZone` in the app, `resolveTimeZone` on the server.
 */
export const NEURON_TIMEZONE = "America/Vancouver" as const;
