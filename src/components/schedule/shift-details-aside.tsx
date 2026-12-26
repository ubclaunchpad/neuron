"use client";
import * as React from "react";

import Link from "next/link";
import {
  coveragePhase,
  coverageBadges,
} from "@/components/coverage/detail-status";
import { CoverageTimeline } from "@/components/coverage/coverage-timeline";
import { getCoverageTabForRequest } from "@/components/coverage/filters/hooks/use-coverage-tab";
import {
  Ban,
  CheckCircle2,
  Clock3,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  AsideSection,
  AsideSectionHeader,
  AsideSectionTitle,
  AsideSectionCount,
  AsideSectionContent,
  AsideClampedText,
  AsideNavigation,
  Aside,
  AsideHeader,
  AsideControls,
  AsideActions,
  AsideControlGroup,
  AsideClose,
  AsideHeading,
  AsideDivider,
  AsideBody,
  AsideError,
  AsideSkeletonStatus,
  AsideSkeletonHeading,
  AsideSkeletonBody,
} from "@/components/aside";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/ui/avatar";
import { useAuth } from "@/providers/client-auth-provider";
import { usePermission } from "@/hooks/use-permission";
import { useCurrentTime } from "@/hooks/use-current-time";
import { cn } from "@/lib/utils";
import {
  CoverageRequestCategory,
  CoverageRequestCategoryEnum,
} from "@/models/api/coverage";
import type {
  ShiftCoverageSummary,
  SingleShiftWithPersonalContext,
} from "@/models/shift";
import { shiftTiming } from "@/models/check-in";
import { ShiftClassTitle, ShiftFacts, ShiftRoster } from "./detail-roster";
import { attendanceMessage, rosterAttendanceMessage } from "./detail-status";
import { clientApi } from "@/trpc/client";
import { isUnavailable } from "@/trpc/error-message";
import { WithPermission } from "../utils/with-permission";

import NiceModal from "@ebay/nice-modal-react";
import { CancelShiftButton } from "./cancel-shift-button";
import { CheckInAction } from "./check-in-button";
import { RequestCoverageModal } from "./modals/request-coverage-modal";
import { useSchedulePage } from "./schedule-page-context";

const summaryStyles = {
  success: {
    icon: CheckCircle2,
    border: "border-success-foreground",
    color: "text-success-foreground",
  },
  warning: {
    icon: AlertCircle,
    border: "border-warning-foreground",
    color: "text-warning-foreground",
  },
  error: {
    icon: AlertCircle,
    border: "border-destructive",
    color: "text-destructive",
  },
  info: { icon: Clock3, border: "border-primary", color: "text-primary" },
};

function shiftBadge(
  cancelled: boolean,
  { finished, started, soon }: ReturnType<typeof shiftTiming>,
) {
  if (cancelled) return { label: "Cancelled", color: "error" } as const;
  if (finished) return { label: "Complete", color: "success" } as const;
  if (started) return { label: "In progress", color: "warning" } as const;
  return { label: soon ? "Starting soon" : "Upcoming", color: "info" } as const;
}

export function ShiftDetailsAsideById({
  shiftId,
  shiftIds = [],
  onSelectShift,
  refetchInterval,
  timeZone,
}: {
  shiftId: string | null;
  shiftIds?: string[];
  onSelectShift?: (id: string) => void;
  refetchInterval?: number;
  timeZone?: string;
}) {
  const { user } = useAuth();
  const canCheckAttendance = usePermission({
    permission: { shifts: ["check-in"] },
  });
  const {
    data: shift,
    error,
    isError,
    refetch,
  } = clientApi.shift.byId.useQuery(
    { shiftId: shiftId ?? "" },
    {
      enabled: !!shiftId,
      meta: { suppressToast: true },
      refetchInterval,
    },
  );
  const now = useCurrentTime(10000);
  const unavailable = isUnavailable(error?.data?.code);
  const failed = unavailable || (isError && !shift);
  const loading = !shift && !failed;
  const timing = shift && shiftTiming(shift.startAt, shift.endAt, now);
  const {
    started = false,
    finished = false,
    soon = false,
    canCheckIn = false,
  } = timing ?? {};
  const personal: SingleShiftWithPersonalContext | undefined =
    shift && canCheckAttendance && !("coverageRequests" in shift)
      ? shift
      : undefined;
  const roster = shift && "coverageRequests" in shift ? shift : undefined;
  const assigned = personal?.volunteers?.find((v) => v.id === user?.id);
  const requests =
    shift && "coverageRequests" in shift
      ? shift.coverageRequests
      : personal?.coverageRequest
        ? [personal.coverageRequest]
        : [];
  const requested = requests.some(
    (r) =>
      r.requestingVolunteer.id === user?.id &&
      r.status === "open" &&
      !r.requesterCheckedIn,
  );
  const available = !!shift && !started && !shift.canceled;
  const pendingAttendance =
    personal && assigned && !personal.canceled && !personal.attendance;
  const canRequest =
    pendingAttendance && !assigned.coveringFor && !started && !requested;
  const status = shift && timing ? shiftBadge(shift.canceled, timing) : null;
  const sender = shift?.cancelledByUser;
  const message = !shift
    ? null
    : shift.canceled
      ? {
          tone: "error" as const,
          heading: sender
            ? (sender.id === user?.id
                ? "You"
                : sender.name + " " + sender.lastName) + " cancelled this shift"
            : "Shift cancelled",
          detail: shift.cancelReason?.trim(),
        }
      : assigned && timing
        ? attendanceMessage(
            shift.startAt,
            timing,
            personal?.attendance,
            requested,
          )
        : roster && timing && shift.termPublished
          ? rosterAttendanceMessage(timing, roster.volunteers)
          : null;
  const summaryStyle = summaryStyles[message?.tone ?? "info"];
  const Icon = shift?.canceled ? Ban : summaryStyle.icon;
  const showCheckIn = pendingAttendance && (canCheckIn || (soon && !requested));
  const showNavigation = !!onSelectShift && shiftIds.length > 0;
  return (
    <Aside aria-busy={loading || undefined}>
      <AsideHeader>
        <AsideControls>
          {loading ? (
            <AsideSkeletonStatus />
          ) : (
            !failed &&
            shift && (
              <Badge variant="compact" color={status?.color}>
                {status?.label}
              </Badge>
            )
          )}
          <AsideActions>
            {(available || showNavigation) && (
              <AsideControlGroup>
                {!failed && shift && (
                  <React.Fragment key={shiftId}>
                    {available && (
                      <CancelShiftButton shift={shift} timeZone={timeZone} />
                    )}
                  </React.Fragment>
                )}
                {showNavigation && (
                  <AsideNavigation
                    itemLabel="shift"
                    ids={shiftIds}
                    selected={shiftId ?? ""}
                    onSelect={onSelectShift}
                  />
                )}
              </AsideControlGroup>
            )}
            <AsideClose />
          </AsideActions>
        </AsideControls>
        <AsideHeading key={`heading-${shiftId}`}>
          {loading ? (
            <AsideSkeletonHeading />
          ) : (
            !failed &&
            shift && (
              <>
                <ShiftClassTitle course={shift.class} />
              </>
            )
          )}
        </AsideHeading>
        {!failed && shift && (
          <React.Fragment key={shiftId}>
            {message && (
              <section
                className={cn(
                  "mt-1 flex flex-wrap items-center gap-2 border-l-2 pl-2.5 text-sm",
                  summaryStyle.border,
                )}
              >
                <Icon
                  aria-hidden
                  className={cn(
                    "mt-0.5 size-4 shrink-0 self-start",
                    summaryStyle.color,
                  )}
                />
                <div className="min-w-0 flex-1 basis-40 leading-5">
                  <p aria-live="polite" className="font-medium">
                    {message.heading}
                  </p>
                  {message.detail && (
                    <p
                      className={
                        shift.canceled ? "text-xs" : "text-muted-foreground"
                      }
                    >
                      {message.detail}
                    </p>
                  )}
                </div>
                {shift.canceled && (
                  <CancelShiftButton shift={shift} timeZone={timeZone} />
                )}
                {showCheckIn && (
                  <WithPermission
                    permissions={{ permission: { shifts: ["check-in"] } }}
                  >
                    {canCheckIn ? (
                      <CheckInAction
                        shiftId={shift.id}
                        size="sm"
                        variant="default"
                      />
                    ) : (
                      <SimpleTooltip content={message.heading}>
                        <Button size="sm" disabled focusableWhenDisabled>
                          Check in
                        </Button>
                      </SimpleTooltip>
                    )}
                  </WithPermission>
                )}
              </section>
            )}
          </React.Fragment>
        )}
        <AsideDivider />
      </AsideHeader>
      <AsideBody key={shiftId}>
        {failed ? (
          <AsideError
            onRetry={unavailable ? undefined : () => void refetch()}
          />
        ) : !shift ? (
          <AsideSkeletonBody />
        ) : (
          <>
            <ShiftFacts shift={shift} timeZone={timeZone} />
            {requests.length > 0 && (
              <AsideSection>
                <AsideSectionHeader>
                  <AsideSectionTitle>
                    {requests.length > 1
                      ? "Coverage requests"
                      : "Coverage request"}
                  </AsideSectionTitle>
                  {!!(requests.length > 1 ? requests.length : undefined) && (
                    <AsideSectionCount>
                      {requests.length > 1 ? requests.length : undefined}
                    </AsideSectionCount>
                  )}
                </AsideSectionHeader>
                <AsideSectionContent>
                  <div className="flex flex-col gap-5">
                    {requests.map((request) => (
                      <ShiftRequest
                        key={request.id}
                        request={request}
                        started={started}
                        cancelled={shift.canceled}
                        timeZone={timeZone}
                      />
                    ))}
                  </div>
                </AsideSectionContent>
              </AsideSection>
            )}
            <ShiftRoster
              instructors={shift.instructors}
              volunteers={shift.volunteers}
              finished={finished && !shift.canceled && shift.termPublished}
              control={
                canRequest && (
                  <WithPermission
                    permissions={{ permission: { coverage: ["request"] } }}
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        NiceModal.show(RequestCoverageModal, {
                          shift: personal,
                        })
                      }
                    >
                      Request coverage
                    </Button>
                  </WithPermission>
                )
              }
            />
            <AsideSection>
              <AsideSectionHeader>
                <AsideSectionTitle>About</AsideSectionTitle>
              </AsideSectionHeader>
              <AsideSectionContent>
                <AsideClampedText text={shift.class.description} />
              </AsideSectionContent>
            </AsideSection>
          </>
        )}
      </AsideBody>
    </Aside>
  );
}

export function ShiftDetailsAside() {
  const { selectedShiftId, shifts, openAsideFor } = useSchedulePage();

  return (
    <ShiftDetailsAsideById
      shiftId={selectedShiftId}
      shiftIds={shifts.map((s) => s.id)}
      onSelectShift={(id) => openAsideFor(id, { followDate: true })}
    />
  );
}

function ShiftRequest({
  request,
  started,
  cancelled,
  timeZone,
}: {
  request: ShiftCoverageSummary;
  started: boolean;
  cancelled: boolean;
  timeZone?: string;
}) {
  const { user } = useAuth();
  const canViewAll = usePermission({ permission: { shifts: ["view-all"] } });
  const who = request.requestingVolunteer;
  const mine = who.id === user?.id;
  const covering = request.coveredByVolunteer?.id === user?.id;
  const name = who.name + " " + who.lastName;
  const phase = coveragePhase(
    request.status,
    started,
    cancelled,
    !!request.coveredByVolunteer,
    request.requesterCheckedIn,
  );
  const badge = coverageBadges[phase];
  const tab = getCoverageTabForRequest({
    canViewAll,
    status: request.status,
    phase,
    started,
    isRequester: mine,
    isCoverer: covering,
  });
  const category = CoverageRequestCategoryEnum.safeParse(request.category);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <UserAvatar size="sm" shape="lg" fallbackText={name} src={who.image} />
        <span className="truncate font-medium">
          {name}
          {mine ? " (you)" : ""}
        </span>
        <Badge variant="colored" color={badge.color}>
          {badge.label}
        </Badge>
        <WithPermission permissions={{ permission: { coverage: ["view"] } }}>
          <Button
            variant="link-primary"
            className="ml-auto"
            aria-label={`View request for ${name}`}
            render={
              <Link
                href={{
                  pathname: "/coverage",
                  query: { coverageId: request.id, tab },
                }}
              />
            }
          >
            View request
            <ArrowRight aria-hidden />
          </Button>
        </WithPermission>
      </div>
      <CoverageTimeline
        request={request}
        phase={phase}
        cancelled={cancelled}
        timeZone={timeZone}
        reason={
          category.success && (
            <WithPermission
              permissions={{
                permission: { shifts: ["view-all"] },
              }}
            >
              <p>Reason · {CoverageRequestCategory.getName(category.data)}</p>
            </WithPermission>
          )
        }
      />
    </div>
  );
}
