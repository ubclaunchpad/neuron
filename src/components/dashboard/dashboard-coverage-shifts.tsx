"use client";
import type { Temporal } from "@/lib/temporal";

import { groupByDay } from "@/lib/group-by-day";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListErrorState } from "@/components/ui/list-state";
import { DayGroupedList } from "@/components/ui/day-grouped-list";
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
import { WithPermission } from "@/components/utils/with-permission";
import { useCurrentTime } from "@/hooks/use-current-time";
import {
  coveragePhase,
  coverageBadges,
} from "@/components/coverage/detail-status";
import { Badge } from "@/components/ui/badge";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DASHBOARD_POLL_MS } from "./admin/hooks/use-admin-dashboard-data";

function DashboardCoverageItem({
  item,
  onOpen,
  now,
}: {
  item: ListCoverageRequestBase;
  now: Temporal.Instant;
  onOpen: (item: ListCoverageRequestBase) => void;
}) {
  const { user } = useAuth();
  const timeZone = useDisplayTimeZone();
  const { startAt, endAt } = item.shift;
  const isMyRequest = user?.id === item.requestingVolunteer.id;
  const phase = coveragePhase(
    item.status,
    now.epochMilliseconds >= startAt.epochMilliseconds,
    !!item.shift.canceled,
    !!item.coveringVolunteer,
    item.requesterCheckedIn,
  );
  const isOpen = phase === "open";
  const badge = coverageBadges[phase];

  return (
    <ScheduleItemRow
      openLabel={`Open coverage request for ${item.shift.class.name}`}
      onOpen={() => onOpen(item)}
    >
      <ScheduleItemRowBody>
        <ScheduleItemRowAccent seed={item.shift.class.name} />
        <ScheduleItemRowTime
          startAt={startAt}
          endAt={endAt}
          timeZone={timeZone}
        />
        <ScheduleItemRowContent>
          <ScheduleItemRowTitle>{item.shift.class.name}</ScheduleItemRowTitle>
          <ScheduleItemRowDescription>
            {item.shift.class.description}
          </ScheduleItemRowDescription>
        </ScheduleItemRowContent>
      </ScheduleItemRowBody>

      <ScheduleItemRowActions>
        {isOpen && !isMyRequest && (
          <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
            <FillCoverageButton item={item} />
          </WithPermission>
        )}

        {isOpen && isMyRequest && (
          <WithPermission
            permissions={{ permission: { coverage: ["request"] } }}
          >
            <WithdrawCoverageButton item={item} />
          </WithPermission>
        )}
        {!isOpen && (
          <Badge variant="colored" color={badge.color}>
            {badge.label}
          </Badge>
        )}
      </ScheduleItemRowActions>
    </ScheduleItemRow>
  );
}

export function DashboardCoverageShifts() {
  const router = useRouter();
  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();

  const { data, isLoading, isError, refetch } =
    clientApi.coverage.list.useInfiniteQuery(
      {
        status: "open",
        upcomingOnly: true,
        sortOrder: "asc",
        perPage: 8,
      },
      {
        meta: { suppressToast: true },
        refetchInterval: DASHBOARD_POLL_MS,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      },
    );

  const items = useMemo(
    () =>
      (data?.pages.flatMap((page) => page.data) ??
        []) as ListCoverageRequestBase[],
    [data],
  );

  const dayGroups = useMemo(
    () => groupByDay(items, (item) => item.shift.startAt, timeZone),
    [items, timeZone],
  );

  const handleOpen = (item: ListCoverageRequestBase) => {
    router.push(`/coverage?coverageId=${item.id}`);
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <Link href="/coverage" className="inline-flex items-center gap-0.5">
          <CardTitle>Shifts in Need of Coverage</CardTitle>
          <ChevronRight className="size-3.5 text-muted-foreground" />
        </Link>
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-y-auto">
        {isError ? (
          <ListErrorState onRetry={() => void refetch()} />
        ) : (
          <DayGroupedList
            density="compact"
            groups={dayGroups}
            today={now.toZonedDateTimeISO(timeZone).toPlainDate()}
            isLoading={isLoading}
            renderSkeleton={() => <ShiftItemSkeleton />}
            emptyMessage="No shifts need coverage"
            renderItem={(item) => (
              <DashboardCoverageItem
                key={item.id}
                item={item}
                onOpen={handleOpen}
                now={now}
              />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
