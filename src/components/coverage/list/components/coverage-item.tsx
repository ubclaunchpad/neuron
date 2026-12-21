"use client";

import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { Badge } from "@/components/ui/badge";
import {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowColumns,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
} from "@/components/ui/schedule-item-row";
import { WithPermission } from "@/components/utils/with-permission";
import { formatShortDate } from "@/lib/date-format";
import {
  coveragePhase,
  coverageBadges,
} from "@/components/coverage/detail-status";
import { useCurrentTime } from "@/hooks/use-current-time";
import { useAuth } from "@/providers/client-auth-provider";
import {
  useCoveragePage,
  type CoverageListItem,
} from "../coverage-page-context";

export function CoverageItem({
  coverageRequest,
}: {
  coverageRequest: CoverageListItem;
}) {
  const { user } = useAuth();
  const { openAsideFor, selectedCoverageId } = useCoveragePage();
  const { startAt, endAt } = coverageRequest.shift;
  const isSelected = selectedCoverageId === coverageRequest.id;

  const isMyRequest = user?.id === coverageRequest.requestingVolunteer.id;
  const now = useCurrentTime();
  const phase = coveragePhase(
    coverageRequest.status,
    now.epochMilliseconds >= startAt.epochMilliseconds,
    !!coverageRequest.shift.canceled,
    !!coverageRequest.coveringVolunteer,
    coverageRequest.requesterCheckedIn,
  );
  const isOpen = phase === "open";
  const badge = coverageBadges[phase];

  return (
    <ScheduleItemRow
      selected={isSelected}
      openLabel={`Open coverage request for ${coverageRequest.shift.class.name}`}
      onOpen={() => openAsideFor(coverageRequest.id)}
    >
      <ScheduleItemRowBody>
        <ScheduleItemRowAccent seed={coverageRequest.shift.class.name} />
        <ScheduleItemRowTime startAt={startAt} endAt={endAt} />
        <ScheduleItemRowColumns>
          <ScheduleItemRowContent>
            <ScheduleItemRowTitle size="lg">
              {coverageRequest.shift.class.name}
            </ScheduleItemRowTitle>
            <ScheduleItemRowDescription>
              Instructor:{" "}
              {coverageRequest.shift.instructors.length > 0
                ? coverageRequest.shift.instructors
                    .map((i) => `${i.name} ${i.lastName}`)
                    .join(", ")
                : "None assigned"}
            </ScheduleItemRowDescription>
            <ScheduleItemRowDescription>
              Volunteer(s):{" "}
              {coverageRequest.shift.volunteers.length > 0
                ? coverageRequest.shift.volunteers
                    .map((v) => `${v.name} ${v.lastName}`)
                    .join(", ")
                : "None assigned"}
            </ScheduleItemRowDescription>
          </ScheduleItemRowContent>
          <ScheduleItemRowContent>
            <ScheduleItemRowTitle>
              Requested by:{" "}
              <span className="font-bold">
                {coverageRequest.requestingVolunteer.name}{" "}
                {coverageRequest.requestingVolunteer.lastName}
              </span>
            </ScheduleItemRowTitle>
            <ScheduleItemRowDescription>
              Requested on: {formatShortDate(coverageRequest.requestedAt)}
            </ScheduleItemRowDescription>
          </ScheduleItemRowContent>
        </ScheduleItemRowColumns>
      </ScheduleItemRowBody>

      <ScheduleItemRowActions className="min-w-24">
        {isOpen && !isMyRequest && (
          <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
            <FillCoverageButton item={coverageRequest} />
          </WithPermission>
        )}

        {isOpen && isMyRequest && (
          <WithPermission
            permissions={{ permission: { coverage: ["request"] } }}
          >
            <WithdrawCoverageButton item={coverageRequest} />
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
