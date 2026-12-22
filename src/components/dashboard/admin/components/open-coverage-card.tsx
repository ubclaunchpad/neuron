"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  coverageBadges,
  coveragePhase,
} from "@/components/coverage/detail-status";
import { groupCoverageItemsByDay } from "@/components/coverage/list/utils";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { Temporal } from "@/lib/temporal";
import type { ListCoverageRequestBase } from "@/models/coverage";

export function OpenCoverageCard({
  items,
  today,
  now,
  isLoading,
  isError,
  onRetry,
  selectedCoverageId,
  onSelectCoverage,
}: {
  items: ListCoverageRequestBase[];
  today: Temporal.PlainDate;
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedCoverageId: string | null;
  onSelectCoverage: (coverageId: string) => void;
}) {
  const groups = groupCoverageItemsByDay(items);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="shrink-0">
        <Link
          href="/coverage"
          className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle>Open Coverage</CardTitle>
          <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
        </Link>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        <ScrollArea scrollShadow className="-mr-3 -ml-1 min-h-0 flex-1">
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
                    openLabel={`Open coverage request for ${item.shift.class.name}`}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed={item.shift.class.name} />
                      <ScheduleItemRowTime
                        startAt={item.shift.startAt}
                        endAt={item.shift.endAt}
                        timeZone={NEURON_TIMEZONE}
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
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
