"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { DashboardGrid, DashboardLayout } from "./dashboard-layout";
import { CoverageAsideById } from "@/components/coverage/list/coverage-aside";
import { groupCoverageItemsByDay } from "@/components/coverage/list/utils";
import {
  coverageBadges,
  coveragePhase,
} from "@/components/coverage/detail-status";
import { ShiftDetailsAsideById } from "@/components/schedule/shift-details-aside";
import { shiftTiming } from "@/components/schedule/detail-status";
import { useShiftRange } from "@/components/schedule/hooks/use-shift-range";
import { ShiftItemSkeleton } from "@/components/schedule/shift-item-skeleton";
import { UserCardSkeleton } from "@/components/members/list-skeleton";
import { UserAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DayGroupedList,
  type DayGroup,
} from "@/components/ui/day-grouped-list";
import { ListEmptyState, ListErrorState } from "@/components/ui/list-state";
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
import { SkeletonList, SkeletonListGroup } from "@/components/ui/skeleton";
import { WithPermission } from "@/components/utils/with-permission";
import { useCurrentTime } from "@/hooks/use-current-time";
import { usePermission } from "@/hooks/use-permission";
import { useImageUrl } from "@/lib/build-image-url";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { formatTime } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { UserStatus } from "@/models/interfaces";
import type { AttendanceAlert, ListShift } from "@/models/shift";
import type { ListUser } from "@/models/user";
import { clientApi } from "@/trpc/client";
import {
  formatElapsed,
  hasCheckedIn,
  isRosterShift,
  shiftPriority,
} from "./admin-dashboard-utils";

const dateOptions = { timeZone: NEURON_TIMEZONE };

type ActiveAside =
  | { kind: "shift"; id: string; source: "today" | "missing" }
  | { kind: "coverage"; id: string };

function MissingCheckInsCard({
  items,
  now,
  isLoading,
  isError,
  onRetry,
  selectedShiftId,
  onSelectShift,
}: {
  items: AttendanceAlert[];
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedShiftId: string | null;
  onSelectShift: (shiftId: string) => void;
}) {
  return (
    <Card className="flex max-h-full min-h-0 flex-col">
      <CardHeader className="shrink-0">
        <CardTitle>Missing Check-ins</CardTitle>
        {!isLoading && !isError && items.length > 0 && (
          <CardAction>
            <Badge variant="compact" color="warning">
              {items.length}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-col">
        <ScrollArea scrollShadow className="-mr-3 -ml-1 min-h-0">
          {isLoading ? (
            <SkeletonListGroup itemRenderer={() => <ShiftItemSkeleton />} />
          ) : isError ? (
            <ListErrorState onRetry={onRetry} />
          ) : items.length === 0 ? (
            <ListEmptyState title="No missing check-ins">
              All expected volunteers have checked in
            </ListEmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {items.map((alert) => {
                const { shiftId, className, startAt, endAt, volunteer, kind } =
                  alert;
                const fullName = `${volunteer.name} ${volunteer.lastName}`;
                const timing = shiftTiming(startAt, endAt, now);
                // Let returned alerts advance live across close/end boundaries
                // between 60s server refetches.
                const status =
                  kind === "late"
                    ? "late"
                    : timing.finished
                      ? "missed-shift"
                      : timing.closed
                        ? "missed-check-in"
                        : alert.status;
                const secondaryTime =
                  kind === "late"
                    ? alert.checkedInAt
                      ? `${formatElapsed(Math.floor((alert.checkedInAt.epochMilliseconds - startAt.epochMilliseconds) / 60_000))} late`
                      : "Late"
                    : status === "missed-shift"
                      ? `Ended ${formatElapsed(Math.floor((now.epochMilliseconds - endAt.epochMilliseconds) / 60_000))} ago`
                      : `${formatElapsed(Math.floor(timing.elapsed / 60_000))} ago`;

                return (
                  <ScheduleItemRow
                    key={`${shiftId}-${volunteer.id}`}
                    selected={selectedShiftId === shiftId}
                    onOpen={() => onSelectShift(shiftId)}
                    openLabel={`Review ${fullName} for ${className}`}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed={className} />
                      <ScheduleItemRowTime
                        primary={formatTime(startAt, dateOptions)}
                        secondary={secondaryTime}
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>{fullName}</ScheduleItemRowTitle>
                        <ScheduleItemRowDescription>
                          {className}
                        </ScheduleItemRowDescription>
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      {status === "late" ? (
                        <Badge variant="compact" color="warning">
                          Checked in late
                        </Badge>
                      ) : status === "missed-shift" ? (
                        <Badge variant="compact" color="error">
                          Missed shift
                        </Badge>
                      ) : status === "missed-check-in" ? (
                        <Badge variant="compact" color="error">
                          Missed check-in
                        </Badge>
                      ) : null}
                      <ChevronRight
                        aria-hidden
                        className="size-4 text-muted-foreground"
                      />
                    </ScheduleItemRowActions>
                  </ScheduleItemRow>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

function TodayClassesCard({
  shifts,
  today,
  now,
  isLoading,
  isError,
  onRetry,
  selectedShiftId,
  onSelectShift,
}: {
  shifts: ListShift[];
  today: Temporal.PlainDate;
  now: Temporal.Instant;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedShiftId: string | null;
  onSelectShift: (shiftId: string) => void;
}) {
  const groups: DayGroup<ListShift>[] = shifts.length
    ? [{ date: today, items: shifts }]
    : [];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="shrink-0">
        <Link
          href="/schedule"
          className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle>Today’s Classes</CardTitle>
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
              emptyMessage="No classes scheduled today"
              renderItem={(shift) => {
                const state = shiftTiming(shift.startAt, shift.endAt, now);
                const rosterShift = isRosterShift(shift) ? shift : null;
                const rosterCount = rosterShift?.attendance.length ?? 0;
                const checkedIn =
                  rosterShift?.attendance.filter(hasCheckedIn).length ?? 0;
                const openCoverageCount =
                  rosterShift?.coverageRequests.filter(
                    (request) =>
                      request.status === "open" && !request.requesterCheckedIn,
                  ).length ?? 0;

                const description = rosterShift
                  ? state.started
                    ? `${checkedIn} of ${rosterCount} checked in`
                    : `${rosterCount} ${rosterCount === 1 ? "volunteer" : "volunteers"} assigned`
                  : (shift.classDescription ?? undefined);

                return (
                  <ScheduleItemRow
                    key={shift.id}
                    selected={selectedShiftId === shift.id}
                    onOpen={() => onSelectShift(shift.id)}
                    openLabel={`Open ${shift.className} at ${formatTime(shift.startAt, dateOptions)}`}
                  >
                    <ScheduleItemRowBody>
                      <ScheduleItemRowAccent seed={shift.className} />
                      <ScheduleItemRowTime
                        startAt={shift.startAt}
                        endAt={shift.endAt}
                        timeZone={NEURON_TIMEZONE}
                      />
                      <ScheduleItemRowContent>
                        <ScheduleItemRowTitle>
                          {shift.className}
                        </ScheduleItemRowTitle>
                        {description && (
                          <ScheduleItemRowDescription>
                            {description}
                          </ScheduleItemRowDescription>
                        )}
                      </ScheduleItemRowContent>
                    </ScheduleItemRowBody>
                    <ScheduleItemRowActions>
                      {shift.canceled ? (
                        <Badge variant="compact" color="error">
                          Cancelled
                        </Badge>
                      ) : state.finished ? (
                        <Badge variant="compact" color="success">
                          Complete
                        </Badge>
                      ) : state.started ? (
                        <Badge variant="compact" color="warning">
                          In progress
                        </Badge>
                      ) : openCoverageCount > 0 ? (
                        <Badge variant="compact" color="info">
                          Open coverage
                        </Badge>
                      ) : null}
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

function OpenCoverageCard({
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

function PendingVerificationRow({
  user,
  isVerifying,
  isDenying,
  onVerify,
  onDeny,
}: {
  user: ListUser;
  isVerifying: boolean;
  isDenying: boolean;
  onVerify: (user: ListUser) => void;
  onDeny: (user: ListUser) => void;
}) {
  const fullName = `${user.name} ${user.lastName}`;
  const avatarSrc = useImageUrl(user.image);
  const busy = isVerifying || isDenying;

  return (
    <li className="@container/applicant">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 @min-[26rem]/applicant:grid-cols-[auto_minmax(0,1fr)_auto]">
        <UserAvatar
          size="md"
          shape="lg"
          src={avatarSrc}
          fallbackText={fullName}
        />
        <div className="min-w-0">
          <p className="truncate text-sm leading-5 font-medium">{fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <WithPermission permissions={{ permission: { users: ["activate"] } }}>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 @min-[26rem]/applicant:col-span-1">
            <Button
              variant="default"
              size="sm"
              pending={isVerifying}
              disabled={busy}
              onClick={() => onVerify(user)}
            >
              <Check />
              <span>Verify</span>
            </Button>
            <ConfirmDialog
              title={`Deny ${fullName}’s request?`}
              description="Their account request will be rejected and removed from the pending requests list. You can review rejected users later."
              confirmLabel="Deny request"
              cancelLabel="Keep pending"
              confirmVariant="destructive"
            >
              <Button
                variant="destructive-outline"
                size="sm"
                pending={isDenying}
                disabled={busy}
                onClick={() => onDeny(user)}
              >
                <X />
                <span>Deny</span>
              </Button>
            </ConfirmDialog>
          </div>
        </WithPermission>
      </div>
    </li>
  );
}

function PendingVerificationCard() {
  const apiUtils = clientApi.useUtils();
  const [pendingActions, setPendingActions] = useState<
    Record<string, "verify" | "deny">
  >({});

  const clearPending = (userId: string) =>
    setPendingActions((prev) => {
      if (!(userId in prev)) return prev;
      const { [userId]: _, ...rest } = prev;
      return rest;
    });

  const verificationQuery = clientApi.user.list.useInfiniteQuery(
    {
      statusesToInclude: [UserStatus.unverified],
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      placeholderData: (prev) => prev,
    },
  );

  const countQuery = clientApi.user.verificationCount.useQuery(undefined, {
    meta: { suppressToast: true },
  });

  const users =
    verificationQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const totalCount = countQuery.data ?? users.length;

  const invalidateUsers = async (userId: string) => {
    await Promise.all([
      apiUtils.user.byId.invalidate({ userId }),
      apiUtils.user.list.invalidate(),
      apiUtils.user.verificationCount.invalidate(),
    ]);
  };

  const verifyMutation = clientApi.user.activate.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      await invalidateUsers(userId);
      toast.success(
        target
          ? `${target.name} ${target.lastName} verified`
          : "Account verified",
      );
    },
    onSettled: (_data, _error, variables) => clearPending(variables.userId),
  });

  const rejectMutation = clientApi.user.reject.useMutation({
    onSuccess: async ({ userId }) => {
      const target = users.find((u) => u.id === userId);
      await invalidateUsers(userId);
      toast.success(
        target
          ? `${target.name} ${target.lastName}’s request denied`
          : "Request denied",
      );
    },
    onSettled: (_data, _error, variables) => clearPending(variables.userId),
  });

  return (
    <Card className="flex max-h-full min-h-0 flex-col">
      <CardHeader className="shrink-0">
        <Link
          href="/members?active=verification"
          className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle>Pending Verification</CardTitle>
          <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
        </Link>
        {!verificationQuery.isError && totalCount > 0 && (
          <CardAction>
            <Badge variant="compact" color="muted">
              {totalCount}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-col">
        <ScrollArea scrollShadow className="-mr-3 -ml-1 min-h-0">
          {verificationQuery.isLoading ? (
            <SkeletonList
              numItems={2}
              itemRenderer={() => <UserCardSkeleton />}
            />
          ) : verificationQuery.isError ? (
            <ListErrorState onRetry={() => void verificationQuery.refetch()} />
          ) : users.length === 0 ? (
            <ListEmptyState title="All caught up">
              No accounts are waiting for verification
            </ListEmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {users.map((person) => (
                <PendingVerificationRow
                  key={person.id}
                  user={person}
                  isVerifying={pendingActions[person.id] === "verify"}
                  isDenying={pendingActions[person.id] === "deny"}
                  onVerify={(target) => {
                    setPendingActions((prev) => ({
                      ...prev,
                      [target.id]: "verify",
                    }));
                    verifyMutation.mutate({ userId: target.id });
                  }}
                  onDeny={(target) => {
                    setPendingActions((prev) => ({
                      ...prev,
                      [target.id]: "deny",
                    }));
                    rejectMutation.mutate({ userId: target.id });
                  }}
                />
              ))}
            </ul>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

export function AdminDashboard() {
  const [activeAside, setActiveAside] = useState<ActiveAside | null>(null);
  const now = useCurrentTime();
  const canViewAllShifts = usePermission({
    permission: { shifts: ["view-all"] },
  });

  const todayZdt = now.toZonedDateTimeISO(NEURON_TIMEZONE);
  const today = todayZdt.toPlainDate();
  const todayStart = todayZdt.startOfDay().toInstant();
  const todayEnd = todayZdt
    .startOfDay()
    .add({ days: 1 })
    .subtract({ milliseconds: 1 })
    .toInstant();

  const { shifts, query: shiftsQuery } = useShiftRange({
    start: todayStart,
    end: todayEnd,
    enabled: true,
  });

  const orderedToday = [...shifts].sort((a, b) => {
    const priorityDiff = shiftPriority(a, now) - shiftPriority(b, now);
    if (priorityDiff !== 0) return priorityDiff;
    return a.startAt.epochMilliseconds - b.startAt.epochMilliseconds;
  });

  const attendanceAlertsQuery = clientApi.shift.attendanceAlerts.useQuery(
    undefined,
    {
      enabled: canViewAllShifts,
      meta: { suppressToast: true },
      refetchInterval: 60_000,
    },
  );
  const attendanceAlerts = attendanceAlertsQuery.data ?? [];
  const alertShiftIds = Array.from(
    new Set(attendanceAlerts.map((alert) => alert.shiftId)),
  );

  const coverageQuery = clientApi.coverage.list.useInfiniteQuery(
    {
      status: "open",
      from: now,
      sortOrder: "asc",
      perPage: 10,
    },
    {
      meta: { suppressToast: true },
      placeholderData: (previous) => previous,
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    },
  );

  const coverageItems = (coverageQuery.data?.pages.flatMap(
    (page) => page.data,
  ) ?? []) as ListCoverageRequestBase[];

  return (
    <DashboardLayout
      asideOpen={!!activeAside}
      onAsideOpenChange={(open) => {
        if (!open) setActiveAside(null);
      }}
      asideAriaLabel={
        activeAside?.kind === "coverage"
          ? "Coverage request details"
          : "Shift details"
      }
      aside={
        <>
          {activeAside?.kind === "shift" && (
            <ShiftDetailsAsideById
              shiftId={activeAside.id}
              shiftIds={
                activeAside.source === "missing"
                  ? alertShiftIds
                  : orderedToday.map((shift) => shift.id)
              }
              onSelectShift={(id) =>
                setActiveAside({
                  kind: "shift",
                  id,
                  source: activeAside.source,
                })
              }
            />
          )}
          {activeAside?.kind === "coverage" && (
            <CoverageAsideById
              coverageId={activeAside.id}
              orderedIds={coverageItems.map((request) => request.id)}
              onSelectCoverage={(id) =>
                setActiveAside({ kind: "coverage", id })
              }
            />
          )}
        </>
      }
    >
      <DashboardGrid>
        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <WithPermission
            permissions={{ permission: { shifts: ["view-all"] } }}
          >
            <div className="flex max-h-96 min-h-0 shrink-0 flex-col @min-[56rem]/dashboard:max-h-[45%]">
              <MissingCheckInsCard
                items={attendanceAlerts}
                now={now}
                isLoading={attendanceAlertsQuery.isLoading}
                isError={attendanceAlertsQuery.isError}
                onRetry={() => void attendanceAlertsQuery.refetch()}
                selectedShiftId={
                  activeAside?.kind === "shift" ? activeAside.id : null
                }
                onSelectShift={(id) =>
                  setActiveAside({ kind: "shift", id, source: "missing" })
                }
              />
            </div>
          </WithPermission>
          <div className="min-h-0 flex-1">
            <TodayClassesCard
              shifts={orderedToday}
              today={today}
              now={now}
              isLoading={shiftsQuery.isLoading}
              isError={shiftsQuery.isError}
              onRetry={() => void shiftsQuery.refetch()}
              selectedShiftId={
                activeAside?.kind === "shift" ? activeAside.id : null
              }
              onSelectShift={(id) =>
                setActiveAside({ kind: "shift", id, source: "today" })
              }
            />
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="min-h-0 flex-1">
            <OpenCoverageCard
              items={coverageItems}
              today={today}
              now={now}
              isLoading={coverageQuery.isLoading}
              isError={coverageQuery.isError}
              onRetry={() => void coverageQuery.refetch()}
              selectedCoverageId={
                activeAside?.kind === "coverage" ? activeAside.id : null
              }
              onSelectCoverage={(id) =>
                setActiveAside({ kind: "coverage", id })
              }
            />
          </div>
          <WithPermission permissions={{ permission: { users: ["view"] } }}>
            <div className="flex max-h-96 min-h-0 shrink-0 flex-col @min-[56rem]/dashboard:max-h-[45%]">
              <PendingVerificationCard />
            </div>
          </WithPermission>
        </div>
      </DashboardGrid>
    </DashboardLayout>
  );
}
