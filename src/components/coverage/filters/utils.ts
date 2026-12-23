import { Temporal } from "@/lib/temporal";
import {
  hasActiveFilterBarValues,
  type DateRangeValue,
  type FilterBarValues,
  type FilterOption,
} from "@/components/ui/filter-bar";
import type { CoverageTab } from "@/components/coverage/constants";
import type { LocationType } from "@/models/api/class";
import type {
  CoverageRequestCategory,
  PreferredClassFilter,
} from "@/models/api/coverage";
import type { CoverageFilterValues } from "./types";

export type BuildFilterInputOptions = {
  search?: string;
  canViewAll?: boolean;
  canPreferClasses?: boolean;
  canFillCoverage?: boolean;
  now?: Temporal.Instant;
};

export function hasActiveCoverageFilters(
  filters: FilterBarValues,
  search?: string,
): boolean {
  return Boolean(search?.trim()) || hasActiveFilterBarValues(filters);
}

export function buildFilterInput(
  tab: CoverageTab,
  filters: FilterBarValues,
  options: BuildFilterInputOptions = {},
): CoverageFilterValues {
  const {
    search,
    canViewAll = false,
    canPreferClasses = false,
    canFillCoverage = false,
    now = Temporal.Now.instant(),
  } = options;

  const classes = (filters.classes ?? []) as FilterOption[];
  const dateRange = filters.dateRange as DateRangeValue | undefined;
  const locations = (filters.locations ?? []) as FilterOption[];
  const classCategories = (filters.classCategories ?? []) as FilterOption[];
  const preferredClasses = (filters.preferredClasses ?? []) as FilterOption[];
  const scheduleFit = (filters.scheduleFit ?? []) as FilterOption[];
  const categories = (filters.categories ?? []) as FilterOption[];
  const requestedBy = (filters.requestedBy ?? []) as FilterOption[];
  const coveredBy = (filters.coveredBy ?? []) as FilterOption[];

  const courseIds = classes.map((c) => c.value);
  const input: CoverageFilterValues = {};

  switch (tab) {
    case "upcoming":
      input.status = "open";
      input.from = now;
      input.sortOrder = "asc";
      break;
    case "available":
      input.involvement = "available";
      input.status = "open";
      input.from = now;
      input.sortOrder = "asc";
      break;
    case "covering":
      input.involvement = "covering";
      input.status = "resolved";
      input.from = now;
      input.sortOrder = "asc";
      break;
    case "my-requests":
      input.involvement = "my-requests";
      input.sortOrder = "desc";
      break;
    case "resolved":
      input.status = "resolved";
      input.sortOrder = "desc";
      break;
    case "past":
      input.to = now;
      input.includeUnavailableBeforeStart = !dateRange?.to;
      input.sortOrder = "desc";
      break;
    case "withdrawn":
      input.status = "withdrawn";
      input.sortOrder = "desc";
      break;
  }

  if (dateRange?.from) input.from = Temporal.Instant.from(dateRange.from);
  if (dateRange?.to) input.to = Temporal.Instant.from(dateRange.to);
  if (courseIds.length > 0) input.courseIds = courseIds;
  if (locations.length > 0) {
    input.locationTypes = locations.map((l) => l.value as LocationType);
  }
  if (classCategories.length > 0) {
    input.classCategories = classCategories.map((c) => c.value);
  }

  const trimmedSearch = search?.trim();
  if (trimmedSearch) {
    input.search = trimmedSearch;
  }

  if (canPreferClasses && preferredClasses.length > 0) {
    input.preferredClasses = preferredClasses[0]?.value as PreferredClassFilter;
  }

  if (canFillCoverage && !canViewAll && scheduleFit.length > 0) {
    const fitValues = new Set(scheduleFit.map((s) => s.value));
    if (fitValues.has("no-conflicts")) input.excludeConflicts = true;
    if (fitValues.has("matches-availability")) input.matchesAvailability = true;
  }

  if (canViewAll) {
    if (categories.length > 0) {
      input.categories = categories.map(
        (c) => c.value as CoverageRequestCategory,
      );
    }
    if (requestedBy.length > 0) {
      input.requestingVolunteerIds = requestedBy.map((v) => v.value);
    }
    if (coveredBy.length > 0) {
      input.coveringVolunteerIds = coveredBy.map((v) => v.value);
    }
  }

  return input;
}
