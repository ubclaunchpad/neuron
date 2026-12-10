export const NEURON_TIMEZONE = "America/Vancouver" as const; // All of our users are in Vancouver, no need to over complicate
// BC observes daylight time year-round. Hardcoded so server and browser
// timezone data cannot disagree during hydration.
export const NEURON_TIMEZONE_LABEL = "PDT";
