"use client";

import { parseAsStringEnum, useQueryState } from "nuqs";
import {
  ADMIN_COVERAGE_TABS,
  COVERAGE_TABS,
  VOLUNTEER_COVERAGE_TABS,
  type CoverageTab,
} from "@/components/coverage/constants";
import type { CoveragePhase } from "@/components/coverage/detail-status";
import { usePermission } from "@/hooks/use-permission";
import type { CoverageStatus } from "@/models/api/coverage";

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

export function getCoverageTabForRequest({
  canViewAll,
  status,
  phase,
  started,
  isRequester,
  isCoverer,
}: {
  canViewAll: boolean;
  status: CoverageStatus;
  phase: CoveragePhase;
  started: boolean;
  isRequester: boolean;
  isCoverer: boolean;
}): CoverageTab {
  if (canViewAll) {
    if (
      status === "cancelled" ||
      phase === "checked-in" ||
      phase === "cancelled"
    )
      return "past";
    if (status === "open") return started ? "past" : "upcoming";
    return status;
  }

  if (isRequester) return "my-requests";
  if (phase === "checked-in" || phase === "cancelled" || started) return "past";
  if (status === "resolved" && isCoverer) return "covering";
  if (status === "open") return "available";
  return "past";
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
