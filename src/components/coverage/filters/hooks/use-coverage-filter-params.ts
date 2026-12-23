"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useFilterBarValues } from "@/components/ui/filter-bar";
import {
  COVERAGE_FILTERS_QUERY_KEY,
  COVERAGE_SEARCH_QUERY_KEY,
} from "@/components/coverage/constants";
import { useCoverageTab } from "./use-coverage-tab";

export function useCoverageSearch() {
  return useQueryState(
    COVERAGE_SEARCH_QUERY_KEY,
    parseAsString.withDefault(""),
  );
}

export function useCoverageFilterParams() {
  const [tab] = useCoverageTab();
  const [search] = useCoverageSearch();
  const filters = useFilterBarValues(COVERAGE_FILTERS_QUERY_KEY);

  return { tab, filters, search };
}
