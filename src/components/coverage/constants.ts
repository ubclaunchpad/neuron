export const ADMIN_COVERAGE_TABS = [
  "upcoming",
  "resolved",
  "past",
  "withdrawn",
] as const;

export const VOLUNTEER_COVERAGE_TABS = [
  "available",
  "covering",
  "my-requests",
  "past",
] as const;

export const COVERAGE_TABS = [
  "upcoming",
  "resolved",
  "past",
  "withdrawn",
  "available",
  "covering",
  "my-requests",
] as const;

export type CoverageTab = (typeof COVERAGE_TABS)[number];

export const COVERAGE_TAB_LABELS: Record<CoverageTab, string> = {
  upcoming: "Upcoming",
  resolved: "Resolved",
  past: "Past",
  withdrawn: "Withdrawn",
  available: "Available",
  covering: "Covering",
  "my-requests": "My Requests",
};

export const COVERAGE_FILTERS_QUERY_KEY = "filters";
export const COVERAGE_SEARCH_QUERY_KEY = "q";

export const LOCATION_TYPE_FILTER_OPTIONS = [
  { label: "In-Person", value: "InPerson" },
  { label: "Online", value: "MeetingLink" },
] as const;

export const SCHEDULE_FIT_FILTER_OPTIONS = [
  { label: "No shift conflicts", value: "no-conflicts" },
  { label: "Matches my availability", value: "matches-availability" },
] as const;
