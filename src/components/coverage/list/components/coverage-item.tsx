"use client";

import { CalendarCheck, CalendarX } from "lucide-react";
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
import type { Temporal } from "@/lib/temporal";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import {
  useCoveragePage,
  type CoverageListItem,
} from "../coverage-page-context";

export function CoverageItem({
  coverageRequest,
  now,
}: {
  coverageRequest: CoverageListItem;
  now: Temporal.Instant;
}) {
  const { user } = useAuth();
  const timeZone = useDisplayTimeZone();
  const { openAsideFor, selectedCoverageId } = useCoveragePage();
  if (coverageRequest.shift.canceled) return null;
  const { startAt, endAt } = coverageRequest.shift;
  const isSelected = selectedCoverageId === coverageRequest.id;

  const isMyRequest = user?.id === coverageRequest.requestingVolunteer.id;
  const phase = coveragePhase(
    coverageRequest.status,
    now.epochMilliseconds >= startAt.epochMilliseconds,
    !!coverageRequest.shift.canceled,
    !!coverageRequest.coveringVolunteer,
    coverageRequest.requesterCheckedIn,
  );
  const isOpen = phase === "open";
  const badge = coverageBadges[phase];
  const showConflictBadge =
    isOpen && !isMyRequest && coverageRequest.hasScheduleConflict === true;
  const showAvailabilityBadge =
    isOpen &&
    !isMyRequest &&
    !coverageRequest.hasScheduleConflict &&
    coverageRequest.matchesAvailability === true;

  return (
    <ScheduleItemRow
      selected={isSelected}
      openLabel={`Open coverage request for ${coverageRequest.shift.class.name}`}
      onOpen={() => openAsideFor(coverageRequest.id)}
    >
      <ScheduleItemRowBody>
        <ScheduleItemRowAccent seed={coverageRequest.shift.class.name} />
        <ScheduleItemRowTime
          startAt={startAt}
          endAt={endAt}
          timeZone={timeZone}
        />
        <ScheduleItemRowColumns>
          <ScheduleItemRowContent>
            <div className="flex flex-wrap items-center gap-2">
              <ScheduleItemRowTitle size="lg">
                {coverageRequest.shift.class.name}
              </ScheduleItemRowTitle>
              {showConflictBadge && (
                <Badge variant="compact" color="warning">
                  <CalendarX aria-hidden />
                  Conflict
                </Badge>
              )}
              {showAvailabilityBadge && (
                <Badge variant="compact" color="success">
                  <CalendarCheck aria-hidden />
                  Matches availability
                </Badge>
              )}
            </div>
            <ScheduleItemRowDescription>
              Instructor:{" "}
              {coverageRequest.shift.instructors.length > 0
                ? coverageRequest.shift.instructors
                    .map((i) => `${i.name} ${i.lastName}`)
                    .join(", ")
                : "None assigned"}
            </ScheduleItemRowDescription>
            {coverageRequest.shift.volunteers !== undefined && (
              <ScheduleItemRowDescription>
                Volunteer(s):{" "}
                {coverageRequest.shift.volunteers.length > 0
                  ? coverageRequest.shift.volunteers
                      .map((v) => `${v.name} ${v.lastName}`)
                      .join(", ")
                  : "None assigned"}
              </ScheduleItemRowDescription>
            )}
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
              Requested on:{" "}
              {formatShortDate(coverageRequest.requestedAt, { timeZone })}
            </ScheduleItemRowDescription>
          </ScheduleItemRowContent>
        </ScheduleItemRowColumns>
      </ScheduleItemRowBody>

      <ScheduleItemRowActions className="min-w-24">
        {isOpen && !isMyRequest && (
          <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
            <FillCoverageButton item={coverageRequest} tooltipAlign="end" />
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
