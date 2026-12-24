import { z } from "zod";
import { Temporal } from "@/lib/temporal";
import {
  isFilterValueActive,
  type DateRangeValue,
  type FilterBarValue,
  type FilterBarValues,
  type FilterOption,
} from "@/components/ui/filter-bar";
import type { CoverageTab } from "@/components/coverage/constants";
import { LocationTypeEnum, type LocationType } from "@/models/api/class";
import {
  CoverageRequestCategoryEnum,
  PreferredClassFilterEnum,
  type CoverageRequestCategory,
} from "@/models/api/coverage";
import type { CoverageFilterValues } from "./types";

const uuidSchema = z.string().uuid();

export type CoverageFilterPermissions = {
  canViewAll?: boolean;
  canPreferClasses?: boolean;
  canFillCoverage?: boolean;
};

export type BuildFilterInputOptions = CoverageFilterPermissions & {
  search?: string;
  now?: Temporal.Instant;
};

function getOptionArray(value: FilterBarValue | undefined): FilterOption[] {
  return Array.isArray(value) ? value : [];
}

function getDateRange(
  value: FilterBarValue | undefined,
): DateRangeValue | undefined {
  return value && !Array.isArray(value) ? value : undefined;
}

function tryParseInstant(
  raw: string | undefined,
): Temporal.Instant | undefined {
  if (!raw) return undefined;
  try {
    return Temporal.Instant.from(raw);
  } catch {
    return undefined;
  }
}

function parseValidValues<T extends string>(
  options: FilterOption[],
  schema: z.ZodType<T>,
): T[] {
  const result: T[] = [];
  for (const option of options) {
    const parsed = schema.safeParse(option.value);
    if (parsed.success) result.push(parsed.data);
  }
  return result;
}

export function hasActiveCoverageFilters(
  filters: FilterBarValues,
  search?: string,
  permissions?: CoverageFilterPermissions,
): boolean {
  if (Boolean(search?.trim())) return true;

  const allowedKeys = new Set([
    "classes",
    "dateRange",
    "locations",
    "classCategories",
  ]);
  if (!permissions || permissions.canPreferClasses) {
    allowedKeys.add("preferredClasses");
  }
  if (
    !permissions ||
    (permissions.canFillCoverage && !permissions.canViewAll)
  ) {
    allowedKeys.add("scheduleFit");
  }
  if (!permissions || permissions.canViewAll) {
    allowedKeys.add("categories");
    allowedKeys.add("requestedBy");
    allowedKeys.add("coveredBy");
  }

  return Object.entries(filters).some(
    ([key, val]) => allowedKeys.has(key) && isFilterValueActive(val),
  );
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

  const classes = getOptionArray(filters.classes);
  const dateRange = getDateRange(filters.dateRange);
  const locations = getOptionArray(filters.locations);
  const classCategories = getOptionArray(filters.classCategories);
  const preferredClasses = getOptionArray(filters.preferredClasses);
  const scheduleFit = getOptionArray(filters.scheduleFit);
  const categories = getOptionArray(filters.categories);
  const requestedBy = getOptionArray(filters.requestedBy);
  const coveredBy = getOptionArray(filters.coveredBy);

  const parsedFrom = tryParseInstant(dateRange?.from);
  const parsedTo = tryParseInstant(dateRange?.to);
  const courseIds = parseValidValues(classes, uuidSchema);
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
      input.includeUnavailableBeforeStart = !parsedTo;
      input.sortOrder = "desc";
      break;
    case "withdrawn":
      input.status = "withdrawn";
      input.sortOrder = "desc";
      break;
  }

  if (parsedFrom) input.from = parsedFrom;
  if (parsedTo) input.to = parsedTo;
  if (courseIds.length > 0) input.courseIds = courseIds;

  const locationTypes = parseValidValues<LocationType>(
    locations,
    LocationTypeEnum,
  );
  if (locationTypes.length > 0) {
    input.locationTypes = locationTypes;
  }

  const validClassCategories = classCategories
    .map((c) => c.value)
    .filter((v) => v.length > 0);
  if (validClassCategories.length > 0) {
    input.classCategories = validClassCategories;
  }

  const trimmedSearch = search?.trim();
  if (trimmedSearch) {
    input.search = trimmedSearch;
  }

  if (canPreferClasses && preferredClasses.length > 0) {
    const parsedPreferred = PreferredClassFilterEnum.safeParse(
      preferredClasses[0]?.value,
    );
    if (parsedPreferred.success) {
      input.preferredClasses = parsedPreferred.data;
    }
  }

  if (canFillCoverage && !canViewAll && scheduleFit.length > 0) {
    const fitValues = new Set(scheduleFit.map((s) => s.value));
    if (fitValues.has("no-conflicts")) input.excludeConflicts = true;
    if (fitValues.has("matches-availability")) input.matchesAvailability = true;
  }

  if (canViewAll) {
    const validCategories = parseValidValues<CoverageRequestCategory>(
      categories,
      CoverageRequestCategoryEnum,
    );
    if (validCategories.length > 0) {
      input.categories = validCategories;
    }
    const validRequestedBy = parseValidValues(requestedBy, uuidSchema);
    if (validRequestedBy.length > 0) {
      input.requestingVolunteerIds = validRequestedBy;
    }
    const validCoveredBy = parseValidValues(coveredBy, uuidSchema);
    if (validCoveredBy.length > 0) {
      input.coveringVolunteerIds = validCoveredBy;
    }
  }

  return input;
}
