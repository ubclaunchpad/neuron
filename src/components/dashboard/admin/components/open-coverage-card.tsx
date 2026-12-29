"use client";

import { DashboardCard } from "@/components/dashboard/dashboard-layout";
import {
  coverageBadges,
  coveragePhase,
} from "@/components/coverage/detail-status";
import { groupByDay } from "@/lib/group-by-day";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
import { ListErrorState } from "@/components/ui/list-state";
import {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
} from "@/components/ui/schedule-item-row";
import type { Temporal } from "@/lib/temporal";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";

export function OpenCoverageCard({
  items,
  totalCount,
  today,
  now,
  isLoading,
  isError,
  onRetry,
  selectedCoverageId,
  onSelectCoverage,
}: {
  items: readonly ListCoverageRequestBase[];
  totalCount: number;
  today: Temporal.PlainDate;
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedCoverageId: string | null;
  onSelectCoverage: (coverageId: string) => void;
}) {
  const timeZone = useDisplayTimeZone();
  const groups = groupByDay(items, (item) => item.shift.startAt, timeZone);
  const hasMore = !isLoading && !isError && totalCount > items.length;

  return (
    <DashboardCard
      title="Open Coverage"
      href="/coverage"
      badgeCount={!isLoading && !isError ? totalCount : undefined}
      viewAllLabel={hasMore ? `View all ${totalCount} requests` : undefined}
    >
      {isError ? (
        <ListErrorState onRetry={onRetry} />
      ) : (
        <DayGroupedList
          density="compact"
          today={today}
          groups={groups}
          isLoading={isLoading}
          renderSkeleton={() => <ShiftItemSkeleton />}
          emptyMessage="No shifts need coverage"
          renderItem={(item) => {
            const requester = `${item.requestingVolunteer.name} ${item.requestingVolunteer.lastName}`;
            const phase = coveragePhase(
              item.status,
              now.epochMilliseconds >= item.shift.startAt.epochMilliseconds,
              !!item.shift.canceled,
              !!item.coveringVolunteer,
              item.requesterCheckedIn,
            );
            const badge = coverageBadges[phase];

            return (
              <ScheduleItemRow
                key={item.id}
                selected={selectedCoverageId === item.id}
                onOpen={() => onSelectCoverage(item.id)}
                openLabel={`Open coverage request by ${requester} for ${item.shift.class.name}`}
              >
                <ScheduleItemRowBody>
                  <ScheduleItemRowAccent seed={item.shift.class.name} />
                  <ScheduleItemRowTime
                    startAt={item.shift.startAt}
                    endAt={item.shift.endAt}
                    timeZone={timeZone}
                  />
                  <ScheduleItemRowContent>
                    <ScheduleItemRowTitle>
                      {item.shift.class.name}
                    </ScheduleItemRowTitle>
                    <ScheduleItemRowDescription>
                      Requested by {requester}
                    </ScheduleItemRowDescription>
                  </ScheduleItemRowContent>
                </ScheduleItemRowBody>
                <ScheduleItemRowActions>
                  <Badge variant="colored" color={badge.color}>
                    {badge.label}
                  </Badge>
                </ScheduleItemRowActions>
              </ScheduleItemRow>
            );
          }}
        />
      )}
    </DashboardCard>
  );
}
