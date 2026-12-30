import { z } from "zod";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { parseScheduleDate } from "@/lib/schedule-navigation";
import { Temporal } from "@/lib/temporal";
import type {
  DateRangeValue,
  FilterBarValue,
  FilterBarValues,
  FilterOption,
} from "@/components/ui/filter-bar";
import type { CoverageTab } from "@/components/coverage/constants";
import { LocationTypeEnum } from "@/models/api/class";
import {
  CoverageRequestCategoryEnum,
  PreferredClassFilterEnum,
} from "@/models/api/coverage";
import type { CoverageFilterValues } from "./types";

const uuidSchema = z.string().uuid();

type CoverageFilterPermissions = {
  canViewAll?: boolean;
  canPreferClasses?: boolean;
  canFillCoverage?: boolean;
};

type BuildFilterInputOptions = CoverageFilterPermissions & {
  search?: string;
  now?: Temporal.Instant;
  /** The zone the date filter's days are in. */
  timeZone: string;
};

function getOptionArray(value: FilterBarValue | undefined): FilterOption[] {
  return Array.isArray(value) ? value : [];
}

function getDateRange(
  value: FilterBarValue | undefined,
): DateRangeValue | undefined {
  return value && !Array.isArray(value) ? value : undefined;
}

/** Midnight on the picked day, or the exact instant an older link carries. */
function tryParseDay(
  raw: string | undefined,
  timeZone: string,
  { end = false } = {},
): Temporal.Instant | undefined {
  if (!raw) return undefined;
  try {
    const day = parseScheduleDate(raw);
    if (!day) return Temporal.Instant.from(raw);
    return end
      ? day
          .add({ days: 1 })
          .toZonedDateTime(timeZone)
          .toInstant()
          .subtract({ milliseconds: 1 })
      : day.toZonedDateTime(timeZone).toInstant();
  } catch {
    return undefined;
  }
}

/** The valid values, or undefined if there are none to filter by. */
function parseValues<T extends string>(
  value: FilterBarValue | undefined,
  schema: z.ZodType<T>,
): T[] | undefined {
  const values = getOptionArray(value).flatMap((option) => {
    const parsed = schema.safeParse(option.value);
    return parsed.success ? [parsed.data] : [];
  });
  return values.length > 0 ? values : undefined;
}

function extractCoverageFilters(
  filters: FilterBarValues,
  search: string | undefined,
  {
    canViewAll = false,
    canPreferClasses = false,
    canFillCoverage = false,
  }: CoverageFilterPermissions,
  timeZone: string,
): CoverageFilterValues {
  const dateRange = getDateRange(filters.dateRange);
  const fits = (value: string) =>
    canFillCoverage &&
    !canViewAll &&
    getOptionArray(filters.scheduleFit).some((s) => s.value === value)
      ? true
      : undefined;

  return {
    from: tryParseDay(dateRange?.from, timeZone),
    to: tryParseDay(dateRange?.to, timeZone, { end: true }),
    courseIds: parseValues(filters.classes, uuidSchema),
    locationTypes: parseValues(filters.locations, LocationTypeEnum),
    classCategories: parseValues(filters.classCategories, z.string().min(1)),
    // An empty search is no filter.
    ...(search?.trim() && { search: search.trim() }),
    preferredClasses: canPreferClasses
      ? PreferredClassFilterEnum.safeParse(
          getOptionArray(filters.preferredClasses)[0]?.value,
        ).data
      : undefined,
    excludeConflicts: fits("no-conflicts"),
    matchesAvailability: fits("matches-availability"),
    ...(canViewAll && {
      categories: parseValues(filters.categories, CoverageRequestCategoryEnum),
      requestingVolunteerIds: parseValues(filters.requestedBy, uuidSchema),
      coveringVolunteerIds: parseValues(filters.coveredBy, uuidSchema),
    }),
  };
}

export function hasActiveCoverageFilters(
  filters: FilterBarValues,
  search: string,
  permissions: CoverageFilterPermissions,
): boolean {
  // Any zone will do to tell whether a filter is set.
  const active = extractCoverageFilters(
    filters,
    search,
    permissions,
    NEURON_TIMEZONE,
  );
  return Object.values(active).some((value) => value !== undefined);
}

/** Tabs of what is still to come list the soonest first. */
const TAB_INPUTS: Record<CoverageTab, CoverageFilterValues> = {
  upcoming: { status: "open", sortOrder: "asc" },
  available: { involvement: "available", status: "open", sortOrder: "asc" },
  covering: { involvement: "covering", status: "resolved", sortOrder: "asc" },
  "my-requests": { involvement: "my-requests", sortOrder: "desc" },
  resolved: { status: "resolved", sortOrder: "desc" },
  // The server drops what is still to come, so a range can include today.
  past: { pastOnly: true, sortOrder: "desc" },
  withdrawn: { status: "withdrawn", sortOrder: "desc" },
};

export function buildFilterInput(
  tab: CoverageTab,
  filters: FilterBarValues,
  {
    search,
    now = Temporal.Now.instant(),
    timeZone,
    ...permissions
  }: BuildFilterInputOptions,
): CoverageFilterValues {
  const input = {
    ...TAB_INPUTS[tab],
    ...extractCoverageFilters(filters, search, permissions, timeZone),
  };
  // These tabs start now. A range that starts earlier would add past shifts.
  if (
    input.sortOrder === "asc" &&
    (!input.from || Temporal.Instant.compare(input.from, now) < 0)
  )
    input.from = now;
  return input;
}
