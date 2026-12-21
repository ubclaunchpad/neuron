"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Ban,
  CheckCircle2,
  Clock3,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  AsideContainer,
  AsideBody,
  AsideSection,
  AsideTitle,
  AsideDescription,
  AsideClampedText,
  AsideNavigation,
  AsideHeader,
  AsideLoadError,
} from "@/components/aside";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/providers/client-auth-provider";
import { usePermission } from "@/hooks/use-permission";
import { useCurrentTime } from "@/hooks/use-current-time";
import { formatWeekdayDate } from "@/lib/date-format";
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
import { ShiftFacts, ShiftRoster, CoverageTimeline } from "./detail-roster";
import { attendanceMessage, shiftTiming } from "./detail-status";
import { useRefreshShiftDetails } from "./use-refresh-shift-details";
import { clientApi } from "@/trpc/client";
import { SkeletonAside } from "../ui/skeleton";
import { WithPermission } from "../utils/with-permission";

import { CheckInButton } from "./check-in-button";
import { RequestCoverageButton } from "./request-coverage-button";
import { useSchedulePage } from "./schedule-page-context";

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
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const refresh = useRefreshShiftDetails();
  const cancel = clientApi.shift.cancel.useMutation({
    onSuccess: async () => {
      setCancelling(false);
      toast.success("Shift cancelled");
      await refresh();
    },
  });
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
        tone: "error",
        heading: sender
          ? (sender.id === user?.id
              ? "You"
              : sender.name + " " + sender.lastName) + " cancelled this shift"
          : "Shift cancelled",
        detail: shift.cancelReason ? "“" + shift.cancelReason + "”" : null,
      }
    : assigned
      ? attendanceMessage(
          shift.startAt,
          timing,
          personal?.attendance,
          requested,
        )
      : null;
  const Icon = shift.canceled
    ? Ban
    : message?.tone === "success"
      ? CheckCircle2
      : message?.tone === "info"
        ? Clock3
        : AlertCircle;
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
        tools={
          available && (
            <WithPermission
              permissions={{ permission: { shifts: ["cancel"] } }}
            >
              <SimpleTooltip content="Cancel shift">
                <Button
                  size="icon-sm"
                  variant="ghost-destructive"
                  aria-label="Cancel shift"
                  aria-expanded={cancelling}
                  onClick={() => setCancelling(!cancelling)}
                >
                  <Ban />
                </Button>
              </SimpleTooltip>
            </WithPermission>
          )
        }
        summary={
          available && cancelling ? (
            <form
              className="mt-1 flex flex-col gap-2 border-l-2 border-destructive pl-3 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                cancel.mutate({
                  shiftId: shift.id,
                  cancelReason: reason.trim(),
                });
              }}
            >
              <strong>Cancel {formatWeekdayDate(shift.startAt)}?</strong>
              <p>Only this date is cancelled. Everyone assigned is notified.</p>
              <Textarea
                aria-label="Cancellation reason"
                placeholder="Reason (optional, visible to everyone)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  size="sm"
                  variant="destructive"
                  pending={cancel.isPending}
                >
                  Cancel shift
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cancel.isPending}
                  onClick={() => setCancelling(false)}
                >
                  Keep shift
                </Button>
              </div>
            </form>
          ) : (
            message && (
              <section
                aria-live="polite"
                className={cn(
                  "mt-1 flex items-center gap-2 border-l-2 pl-2.5 text-sm",
                  message.tone === "success"
                    ? "border-success-foreground"
                    : message.tone === "warning"
                      ? "border-warning-foreground"
                      : message.tone === "error"
                        ? "border-destructive"
                        : "border-primary",
                )}
              >
                <Icon
                  aria-hidden
                  className={cn(
                    "mt-0.5 size-4 shrink-0 self-start",
                    message.tone === "success"
                      ? "text-success-foreground"
                      : message.tone === "warning"
                        ? "text-warning-foreground"
                        : message.tone === "error"
                          ? "text-destructive"
                          : "text-primary",
                  )}
                />
                <div className="min-w-0 flex-1 leading-5">
                  <p className="font-medium">{message.heading}</p>
                  {message.detail && (
                    <p
                      className={
                        shift.canceled ? undefined : "text-muted-foreground"
                      }
                    >
                      {message.detail}
                    </p>
                  )}
                </div>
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
          )
        }
      >
        <AsideTitle>{shift.class.name}</AsideTitle>
        <AsideDescription>
          {[shift.class.category, shift.class.subcategory]
            .filter(Boolean)
            .join(" · ")}
        </AsideDescription>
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
                <RequestCoverageButton shift={personal} compact />
              </WithPermission>
            )
          }
        />
        <AsideSection title="About" className="gap-2">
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
  const available = !started && !cancelled;
  return (
    <AsideSection
      title={requests.length > 1 ? "Coverage requests" : "Coverage request"}
      count={requests.length > 1 ? requests.length : undefined}
    >
      <div className="flex flex-col gap-6">
        {requests.map((request) => {
          const who = request.requestingVolunteer;
          const mine = who.id === user?.id;
          const name = who.name + " " + who.lastName;
          const label =
            request.status === "resolved"
              ? "Covered"
              : request.status === "withdrawn"
                ? "Withdrawn"
                : available
                  ? "Open"
                  : "Not covered";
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
                <Badge
                  variant="colored"
                  color={
                    label === "Open"
                      ? "info"
                      : label === "Covered"
                        ? "success"
                        : "muted"
                  }
                >
                  {label}
                </Badge>
                <WithPermission
                  permissions={{ permission: { coverage: ["view"] } }}
                >
                  <Button
                    variant="link-primary"
                    className="ml-auto"
                    aria-label={"View " + name + "’s request"}
                    render={
                      <Link
                        href={{
                          pathname: "/coverage",
                          query: { coverageId: request.id },
                        }}
                      />
                    }
                  >
                    View
                    <ChevronRight />
                  </Button>
                </WithPermission>
              </div>
              <CoverageTimeline
                request={request}
                started={started}
                cancelled={cancelled}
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
