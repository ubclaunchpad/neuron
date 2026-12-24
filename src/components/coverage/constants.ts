import { LocationType } from "@/models/api/class";

export const COVERAGE_TAB_LABELS = {
  upcoming: "Upcoming",
  resolved: "Resolved",
  past: "Past",
  withdrawn: "Withdrawn",
  available: "Available",
  covering: "Covering",
  "my-requests": "My Requests",
} as const;

export type CoverageTab = keyof typeof COVERAGE_TAB_LABELS;

export const COVERAGE_TABS = Object.keys(COVERAGE_TAB_LABELS) as CoverageTab[];

export const ADMIN_COVERAGE_TABS: readonly CoverageTab[] = [
  "upcoming",
  "resolved",
  "past",
  "withdrawn",
];

export const VOLUNTEER_COVERAGE_TABS: readonly CoverageTab[] = [
  "available",
  "covering",
  "my-requests",
  "past",
];

export const COVERAGE_FILTERS_QUERY_KEY = "filters";
export const COVERAGE_SEARCH_QUERY_KEY = "q";

export const LOCATION_TYPE_FILTER_OPTIONS = [
  { label: "In-Person", value: LocationType.InPerson },
  { label: "Online", value: LocationType.MeetingLink },
] as const;

export const PREFERRED_CLASS_FILTER_OPTIONS = [
  { label: "Only preferred", value: "only" },
  { label: "Exclude preferred", value: "exclude" },
] as const;

export const SCHEDULE_FIT_FILTER_OPTIONS = [
  { label: "No shift conflicts", value: "no-conflicts" },
  { label: "Matches my availability", value: "matches-availability" },
] as const;
