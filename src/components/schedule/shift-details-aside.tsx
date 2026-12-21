"use client";

import Link from "next/link";
import {
  coveragePhase,
  coverageBadges,
} from "@/components/coverage/detail-status";
import { CoverageTimeline } from "@/components/coverage/coverage-timeline";
import {
  Ban,
  CheckCircle2,
  Clock3,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  AsideContainer,
  AsideBody,
  AsideSection,
  AsideClampedText,
  AsideNavigation,
  AsideHeader,
  AsideLoadError,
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
  SingleShift,
  SingleShiftWithPersonalContext,
  SingleShiftWithRosterContext,
} from "@/models/shift";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { ShiftClassTitle, ShiftFacts, ShiftRoster } from "./detail-roster";
import { attendanceMessage, shiftTiming } from "./detail-status";
import { clientApi } from "@/trpc/client";
import { SkeletonAside } from "../ui/skeleton";
import { WithPermission } from "../utils/with-permission";

import NiceModal from "@ebay/nice-modal-react";
import { CancelShiftButton } from "./cancel-shift-button";
import { CheckInButton } from "./check-in-button";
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

export function ShiftDetailsAside() {
  const { selectedShiftId } = useSchedulePage();
  const {
    data: shift,
    isPending: isLoadingShift,
    isError,
    refetch,
  } = clientApi.shift.byId.useQuery(
    { shiftId: selectedShiftId ?? "" },
    {
      enabled: !!selectedShiftId,
      meta: { suppressToast: true },
    },
  );

  if (isError && !shift)
    return <AsideLoadError onRetry={() => void refetch()} />;

  if (isLoadingShift || !shift) {
    return <SkeletonAside />;
  }

  return <ShiftDetail key={shift.id} shift={shift} />;
}
function ShiftDetail({
  shift,
}: {
  shift:
    | SingleShift
    | SingleShiftWithPersonalContext
    | SingleShiftWithRosterContext;
}) {
  const { shifts, openAsideFor } = useSchedulePage();
  const { user } = useAuth();
  const now = useCurrentTime(10000);
  const timing = shiftTiming(shift.startAt, shift.endAt, now);
  const { started, finished, soon, canCheckIn } = timing;
  const canCheckAttendance = usePermission({
    permission: { shifts: ["check-in"] },
  });
  const personal: SingleShiftWithPersonalContext | undefined =
    canCheckAttendance && !("coverageRequests" in shift) ? shift : undefined;
  const assigned = personal?.volunteers.some((v) => v.id === user?.id);
  const requests =
    "coverageRequests" in shift
      ? shift.coverageRequests
      : personal?.coverageRequest
        ? [personal.coverageRequest]
        : [];
  const requested = requests.some(
    (r) => r.requestingVolunteer.id === user?.id && r.status === "open",
  );
  const available = !started && !shift.canceled;
  const canRequest =
    personal && assigned && available && !requested && !personal.attendance;
  const status = shift.canceled
    ? "Cancelled"
    : finished
      ? "Complete"
      : started
        ? "In progress"
        : soon
          ? "Starting soon"
          : "Upcoming";
  const sender = shift.cancelledByUser;
  const message = shift.canceled
    ? {
        tone: "error" as const,
        heading: sender
          ? (sender.id === user?.id
              ? "You"
              : sender.name + " " + sender.lastName) + " cancelled this shift"
          : "Shift cancelled",
        detail: shift.cancelReason?.trim(),
      }
    : assigned
      ? attendanceMessage(
          shift.startAt,
          timing,
          personal?.attendance,
          requested,
        )
      : null;
  const summaryStyle = summaryStyles[message?.tone ?? "info"];
  const Icon = shift.canceled ? Ban : summaryStyle.icon;
  const showButton =
    assigned &&
    !shift.canceled &&
    !personal?.attendance &&
    !finished &&
    (soon || canCheckIn) &&
    (!requested || started);
  return (
    <AsideContainer>
      <AsideHeader
        status={
          <Badge
            variant="compact"
            color={
              shift.canceled
                ? "error"
                : finished
                  ? "success"
                  : started
                    ? "warning"
                    : "info"
            }
          >
            {status}
          </Badge>
        }
        nav={
          <AsideNavigation
            ids={shifts.map((s) => s.id)}
            selected={shift.id}
            onSelect={openAsideFor}
          />
        }
        tools={available && <CancelShiftButton shift={shift} />}
        summary={
          message && (
            <section
              aria-live="polite"
              className={cn(
                "mt-1 flex items-center gap-2 border-l-2 pl-2.5 text-sm",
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
              <div className="min-w-0 flex-1 leading-5">
                <p className="font-medium">{message.heading}</p>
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
              {shift.canceled && <CancelShiftButton shift={shift} />}
              {showButton && personal && (
                <WithPermission
                  permissions={{ permission: { shifts: ["check-in"] } }}
                >
                  {canCheckIn ? (
                    <CheckInButton
                      shift={personal}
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
          )
        }
      >
        <ShiftClassTitle course={shift.class} />
      </AsideHeader>
      <AsideBody>
        <ShiftFacts shift={shift} />
        <ShiftRequests
          requests={requests}
          cancelled={shift.canceled}
          started={started}
        />
        <ShiftRoster
          instructors={shift.instructors}
          volunteers={shift.volunteers}
          finished={finished && !shift.canceled}
          control={
            canRequest && (
              <WithPermission
                permissions={{ permission: { coverage: ["request"] } }}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    NiceModal.show(RequestCoverageModal, { shift: personal })
                  }
                >
                  Request coverage
                </Button>
              </WithPermission>
            )
          }
        />
        <AsideSection title="About">
          <AsideClampedText text={shift.class.description} />
        </AsideSection>
      </AsideBody>
    </AsideContainer>
  );
}

function ShiftRequests({
  requests,
  cancelled,
  started,
}: {
  requests: ShiftCoverageSummary[];
  cancelled: boolean;
  started: boolean;
}) {
  const { user } = useAuth();
  if (!requests.length) return null;
  return (
    <AsideSection
      title={requests.length > 1 ? "Coverage requests" : "Coverage request"}
      count={requests.length > 1 ? requests.length : undefined}
    >
      <div className="flex flex-col gap-5">
        {requests.map((request) => {
          const who = request.requestingVolunteer;
          const mine = who.id === user?.id;
          const name = who.name + " " + who.lastName;
          const phase = coveragePhase(request.status, started, cancelled);
          const badge = coverageBadges[phase];
          const tab =
            request.status === "open"
              ? started
                ? "past"
                : "upcoming"
              : request.status;
          const category = CoverageRequestCategoryEnum.safeParse(
            request.category,
          );
          return (
            <div key={request.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <UserAvatar
                  size="sm"
                  shape="lg"
                  fallbackText={name}
                  src={who.image}
                />
                <span className="truncate font-medium">
                  {name}
                  {mine ? " (you)" : ""}
                </span>
                <Badge variant="colored" color={badge.color}>
                  {phase === "resolved"
                    ? "Covered"
                    : phase === "cancelled"
                      ? "Not covered"
                      : badge.label}
                </Badge>
                <WithPermission
                  permissions={{ permission: { coverage: ["view"] } }}
                >
                  <Button
                    variant="link-primary"
                    className="ml-auto"
                    aria-label={`View request for ${name}`}
                    render={
                      <Link
                        href={{
                          pathname: "/coverage",
                          query: {
                            coverageId: request.id,
                            tab,
                          },
                        }}
                      />
                    }
                  >
                    View request
                    <ArrowRight aria-hidden className="size-3.5" />
                  </Button>
                </WithPermission>
              </div>
              <CoverageTimeline
                request={request}
                phase={phase}
                reason={
                  category.success && (
                    <WithPermission
                      permissions={{
                        permission: { shifts: ["view-all"] },
                      }}
                    >
                      <p>
                        Reason ·{" "}
                        {CoverageRequestCategory.getName(category.data)}
                      </p>
                    </WithPermission>
                  )
                }
                action={
                  mine && (
                    <WithPermission
                      permissions={{
                        permission: { coverage: ["request"] },
                      }}
                    >
                      <WithdrawCoverageButton
                        item={request}
                        variant="outline"
                      />
                    </WithPermission>
                  )
                }
              />
            </div>
          );
        })}
      </div>
    </AsideSection>
  );
}
