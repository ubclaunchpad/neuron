"use client";

import { parseAsStringEnum, useQueryState } from "nuqs";
import {
  ADMIN_COVERAGE_TABS,
  COVERAGE_TABS,
  VOLUNTEER_COVERAGE_TABS,
  type CoverageTab,
} from "@/components/coverage/constants";
import { usePermission } from "@/hooks/use-permission";

export function resolveCoverageTab(
  rawTab: CoverageTab | null,
  canViewAll: boolean,
): {
  tab: CoverageTab;
  tabs: readonly CoverageTab[];
} {
  const tabs: readonly CoverageTab[] = canViewAll
    ? ADMIN_COVERAGE_TABS
    : VOLUNTEER_COVERAGE_TABS;
  const defaultTab: CoverageTab = canViewAll ? "upcoming" : "available";
  const tab = rawTab && tabs.includes(rawTab) ? rawTab : defaultTab;
  return { tab, tabs };
}

export function useCoverageTab() {
  const canViewAll = usePermission({ permission: { shifts: ["view-all"] } });
  const [rawTab, setRawTab] = useQueryState(
    "tab",
    parseAsStringEnum<CoverageTab>([...COVERAGE_TABS]),
  );

  const { tab, tabs } = resolveCoverageTab(rawTab, canViewAll);

  return [tab, setRawTab, tabs] as const;
}
