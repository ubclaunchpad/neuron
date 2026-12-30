import { WithPermission } from "@/components/utils/with-permission";
import { WithdrawCoverageButton } from "./primitives/withdraw-coverage-button";
import {
  Timeline,
  TimelineItem,
  TimelineRail,
  TimelineIndicator,
  TimelineSeparator,
  TimelineContent,
  TimelineTitle,
  TimelineDescription,
  type TimelineState,
} from "@/components/ui/timeline";
import type { CoveragePhase } from "./detail-status";
import type { ReactNode } from "react";
import { formatDateTime } from "@/lib/date-format";
import { fullName } from "@/lib/full-name";
import type { ShiftCoverageSummary } from "@/models/shift";
import type { CoverageVolunteer } from "@/models/volunteer";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";

function CoverageStep({
  state,
  title,
  detail,
  children,
}: {
  state: TimelineState;
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <TimelineItem state={state}>
      <TimelineRail>
        <TimelineIndicator />
        <TimelineSeparator />
      </TimelineRail>
      <TimelineContent>
        <div>
          <TimelineTitle>{title}</TimelineTitle>
          {detail && <TimelineDescription>{detail}</TimelineDescription>}
        </div>
        {children}
      </TimelineContent>
    </TimelineItem>
  );
}

export function CoverageTimeline({
  request,
  phase,
  cancelled,
  reason,
  action,
}: {
  request: Omit<
    ShiftCoverageSummary,
    "requestingVolunteer" | "coveredByVolunteer"
  > & {
    requestingVolunteer: CoverageVolunteer;
    coveredByVolunteer?: CoverageVolunteer | null;
  };
  phase: CoveragePhase;
  cancelled?: boolean;
  reason?: ReactNode;
  action?: ReactNode;
}) {
  const { user } = useAuth();
  const timeZone = useDisplayTimeZone();
  const { requestingVolunteer: requester, coveredByVolunteer: cover } = request;
  const mine = requester.id === user?.id;
  const requestedBy = mine ? "You" : fullName(requester);

  const currentAction = mine ? (
    <WithPermission permissions={{ permission: { coverage: ["request"] } }}>
      <WithdrawCoverageButton item={request} variant="outline" />
    </WithPermission>
  ) : (
    action
  );

  return (
    <Timeline aria-label="Progress">
      <CoverageStep
        state="done"
        title={requestedBy + " requested coverage"}
        detail={formatDateTime(request.requestedAt, { timeZone })}
      >
        {reason}
      </CoverageStep>
      {phase === "open" && (
        <>
          <CoverageStep state="current" title="Waiting for a volunteer">
            {currentAction && <div>{currentAction}</div>}
          </CoverageStep>
          <CoverageStep state="next" title="Covered" />
        </>
      )}
      {(phase === "resolved" || (phase === "cancelled" && cover)) && (
        <CoverageStep
          state="done"
          title={
            !cover
              ? "Covered"
              : cover.id === user?.id
                ? "You took this shift"
                : `Covered by ${fullName(cover)}`
          }
        />
      )}
      {phase === "withdrawn" && (
        <CoverageStep state="stopped" title="Withdrawn" />
      )}
      {phase === "missing" && (
        <CoverageStep
          state="stopped"
          title="Not covered"
          detail="The replacement is no longer assigned."
        />
      )}
      {phase === "checked-in" && (
        <CoverageStep
          state="stopped"
          title="Not covered"
          detail={
            mine
              ? "You checked in without a replacement."
              : "The requester checked in without a replacement."
          }
        />
      )}
      {phase === "expired" && (
        <CoverageStep
          state="stopped"
          title="Not covered"
          detail="The class started without a replacement."
        />
      )}
      {cancelled && <CoverageStep state="stopped" title="Shift cancelled" />}
    </Timeline>
  );
}
