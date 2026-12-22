import { Temporal } from "@/lib/temporal";
import type {
  DateRangeValue,
  FilterBarValues,
  FilterOption,
} from "@/components/ui/filter-bar";
import type { CoverageTab } from "@/components/coverage/constants";
import type { CoverageFilterValues } from "./types";

export function buildFilterInput(
  tab: CoverageTab,
  filters: FilterBarValues,
): CoverageFilterValues {
  const classes = (filters.classes ?? []) as FilterOption[];
  const dateRange = filters.dateRange as DateRangeValue | undefined;
  const courseIds = classes.map((c) => c.value);
  const input: CoverageFilterValues = {};

  switch (tab) {
    case "upcoming":
      input.status = "open";
      input.from = Temporal.Now.instant();
      input.sortOrder = "asc";
      break;
    case "resolved":
      input.status = "resolved";
      input.sortOrder = "desc";
      break;
    case "past":
      input.to = Temporal.Now.instant();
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

  return input;
}
