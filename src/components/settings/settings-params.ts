import { parseAsString, parseAsStringLiteral } from "nuqs";

const SETTINGS_TABS = [
  "profile",
  "availability",
  "notifications",
  "security",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const settingsTabParser = parseAsStringLiteral(SETTINGS_TABS);

export const settingsParsers = {
  settings: settingsTabParser,
  // Settings can open over a page with its own "term" parameter.
  availabilityTerm: parseAsString,
};
