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
import type { ShiftCoverageSummary } from "@/models/shift";
import { useAuth } from "@/providers/client-auth-provider";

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
  reason,
  action,
}: {
  request: ShiftCoverageSummary;
  phase: CoveragePhase;
  reason?: ReactNode;
  action?: ReactNode;
}) {
  const { user } = useAuth();
  const { requestingVolunteer: requester, coveredByVolunteer: cover } = request;
  const mine = requester.id === user?.id;
  const requestedBy = mine ? "You" : `${requester.name} ${requester.lastName}`;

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
        detail={formatDateTime(request.requestedAt)}
      >
        {reason}
      </CoverageStep>
      {phase === "open" && (
        <>
          <CoverageStep state="current" title="Waiting for a volunteer">
            {currentAction && <div aria-live="polite">{currentAction}</div>}
          </CoverageStep>
          <CoverageStep state="next" title="Covered" />
        </>
      )}
      {phase === "resolved" && (
        <CoverageStep
          state="done"
          title={
            !cover
              ? "Covered"
              : cover.id === user?.id
                ? "You took this shift"
                : `Covered by ${cover.name} ${cover.lastName}`
          }
        />
      )}
      {phase === "withdrawn" && (
        <CoverageStep state="stopped" title="Withdrawn" />
      )}
      {phase === "cancelled" && (
        <CoverageStep state="stopped" title="Shift cancelled" />
      )}
      {phase === "expired" && (
        <CoverageStep
          state="stopped"
          title="Not covered"
          detail={
            mine
              ? "You’re still on this shift."
              : "The class started without a replacement."
          }
        />
      )}
    </Timeline>
  );
}
