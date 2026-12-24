import { z } from "zod";
import { Temporal } from "@/lib/temporal";
import type {
  DateRangeValue,
  FilterBarValue,
  FilterBarValues,
  FilterOption,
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

function extractCoverageFilters(
  filters: FilterBarValues,
  search: string | undefined,
  permissions: CoverageFilterPermissions,
): CoverageFilterValues {
  const {
    canViewAll = false,
    canPreferClasses = false,
    canFillCoverage = false,
  } = permissions;

  const dateRange = getDateRange(filters.dateRange);
  const parsedFrom = tryParseInstant(dateRange?.from);
  const parsedTo = tryParseInstant(dateRange?.to);
  const extracted: CoverageFilterValues = {};

  if (parsedFrom) extracted.from = parsedFrom;
  if (parsedTo) extracted.to = parsedTo;

  const courseIds = parseValidValues(
    getOptionArray(filters.classes),
    uuidSchema,
  );
  if (courseIds.length > 0) extracted.courseIds = courseIds;

  const locationTypes = parseValidValues<LocationType>(
    getOptionArray(filters.locations),
    LocationTypeEnum,
  );
  if (locationTypes.length > 0) extracted.locationTypes = locationTypes;

  const classCategories = getOptionArray(filters.classCategories)
    .map((c) => c.value)
    .filter((v) => v.length > 0);
  if (classCategories.length > 0) extracted.classCategories = classCategories;

  const trimmedSearch = search?.trim();
  if (trimmedSearch) extracted.search = trimmedSearch;

  if (canPreferClasses) {
    const parsedPreferred = PreferredClassFilterEnum.safeParse(
      getOptionArray(filters.preferredClasses)[0]?.value,
    );
    if (parsedPreferred.success) {
      extracted.preferredClasses = parsedPreferred.data;
    }
  }

  if (canFillCoverage && !canViewAll) {
    const fitValues = new Set(
      getOptionArray(filters.scheduleFit).map((s) => s.value),
    );
    if (fitValues.has("no-conflicts")) extracted.excludeConflicts = true;
    if (fitValues.has("matches-availability")) {
      extracted.matchesAvailability = true;
    }
  }

  if (canViewAll) {
    const categories = parseValidValues<CoverageRequestCategory>(
      getOptionArray(filters.categories),
      CoverageRequestCategoryEnum,
    );
    if (categories.length > 0) extracted.categories = categories;

    const requestingVolunteerIds = parseValidValues(
      getOptionArray(filters.requestedBy),
      uuidSchema,
    );
    if (requestingVolunteerIds.length > 0) {
      extracted.requestingVolunteerIds = requestingVolunteerIds;
    }

    const coveringVolunteerIds = parseValidValues(
      getOptionArray(filters.coveredBy),
      uuidSchema,
    );
    if (coveringVolunteerIds.length > 0) {
      extracted.coveringVolunteerIds = coveringVolunteerIds;
    }
  }

  return extracted;
}

export function hasActiveCoverageFilters(
  filters: FilterBarValues,
  search?: string,
  permissions?: CoverageFilterPermissions,
): boolean {
  const effectivePermissions: CoverageFilterPermissions = permissions ?? {
    canViewAll: true,
    canPreferClasses: true,
    canFillCoverage: true,
  };
  if (
    !permissions &&
    getOptionArray(filters.scheduleFit).some(
      (s) => s.value === "no-conflicts" || s.value === "matches-availability",
    )
  ) {
    return true;
  }
  return (
    Object.keys(extractCoverageFilters(filters, search, effectivePermissions))
      .length > 0
  );
}

export function buildFilterInput(
  tab: CoverageTab,
  filters: FilterBarValues,
  options: BuildFilterInputOptions = {},
): CoverageFilterValues {
  const { search, now = Temporal.Now.instant(), ...permissions } = options;
  const activeFilters = extractCoverageFilters(filters, search, permissions);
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
      input.includeUnavailableBeforeStart = !activeFilters.to;
      input.sortOrder = "desc";
      break;
    case "withdrawn":
      input.status = "withdrawn";
      input.sortOrder = "desc";
      break;
  }

  return { ...input, ...activeFilters };
}
