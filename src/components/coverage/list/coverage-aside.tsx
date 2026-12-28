"use client";
import * as React from "react";

import Link from "next/link";
import { coveragePhase, coverageBadges } from "../detail-status";
import { CoverageTimeline } from "@/components/coverage/coverage-timeline";
import { ArrowRight, CalendarCheck } from "lucide-react";

import {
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
  isUnavailable,
  AsideNote,
  AsideNavigation,
  AsideSection,
  AsideSectionHeader,
  AsideSectionTitle,
  AsideSectionCount,
  AsideSectionActions,
  AsideSectionContent,
} from "@/components/aside";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WithPermission } from "@/components/utils/with-permission";
import {
  ShiftClassTitle,
  ShiftFacts,
  ShiftRoster,
} from "@/components/schedule/detail-roster";
import { useCurrentTime } from "@/hooks/use-current-time";
import { CoverageRequestCategory } from "@/models/api/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { useCoveragePage } from "./coverage-page-context";

export function CoverageAsideById({
  coverageId,
  orderedIds = [],
  onSelectCoverage,
  refetchInterval,
}: {
  coverageId: string | null;
  orderedIds?: string[];
  onSelectCoverage?: (id: string) => void;
  refetchInterval?: number;
}) {
  const now = useCurrentTime();
  const { user } = useAuth();
  const timeZone = useDisplayTimeZone();

  const {
    data: request,
    error,
    isError,
    refetch,
  } = clientApi.coverage.byId.useQuery(
    { coverageRequestId: coverageId ?? "" },
    {
      enabled: !!coverageId,
      meta: { suppressToast: true },
      refetchInterval,
    },
  );

  const unavailable = isUnavailable(error?.data?.code);
  const failed = unavailable || (isError && !request);
  const loading = !request && !failed;
  const shift = request?.shift;
  const started =
    !!shift && now.epochMilliseconds >= shift.startAt.epochMilliseconds;
  const phase =
    request && shift
      ? coveragePhase(
          request.status,
          started,
          !!shift.canceled,
          !!request.coveringVolunteer,
          request.requesterCheckedIn,
        )
      : "open";
  const badge = coverageBadges[phase];
  const hasDetails =
    !!request && "details" in request && request.details !== "";
  const hasComments = !!request && "comments" in request && !!request.comments;
  const showNavigation = !!onSelectCoverage && orderedIds.length > 0;
  const isMyRequest = !!request && user?.id === request.requestingVolunteer.id;
  const isOnShift =
    !!request &&
    (request.shift.volunteers?.some((v) => v.id === user?.id) ?? false);
  const showScheduleConflict =
    !!request &&
    phase === "open" &&
    !isMyRequest &&
    !isOnShift &&
    request.hasScheduleConflict === true;
  const showMatchesAvailability =
    !!request &&
    phase === "open" &&
    !isMyRequest &&
    !isOnShift &&
    !request.hasScheduleConflict &&
    request.matchesAvailability === true;

  return (
    <Aside aria-busy={loading || undefined}>
      <AsideHeader>
        <AsideControls>
          {loading ? (
            <AsideSkeletonStatus />
          ) : (
            !failed &&
            request && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="compact" color={badge.color}>
                  {badge.label}
                </Badge>
                {showMatchesAvailability && (
                  <Badge variant="compact" color="success">
                    <CalendarCheck aria-hidden />
                    Matches availability
                  </Badge>
                )}
              </div>
            )
          )}
          <AsideActions>
            {showNavigation && (
              <AsideControlGroup>
                <AsideNavigation
                  ids={orderedIds}
                  selected={coverageId ?? ""}
                  onSelect={onSelectCoverage}
                  itemLabel="request"
                />
              </AsideControlGroup>
            )}
            <AsideClose />
          </AsideActions>
        </AsideControls>
        <AsideHeading key={`heading-${coverageId}`}>
          {loading ? (
            <AsideSkeletonHeading />
          ) : (
            !failed &&
            request && (
              <>
                <ShiftClassTitle course={request.shift.class} />
              </>
            )
          )}
        </AsideHeading>
        {!failed && request && (
          <React.Fragment key={coverageId}>
            {request.shift.canceled && (
              <p
                role="status"
                className="border-l-2 border-destructive pl-3 text-sm font-medium text-destructive"
              >
                Shift cancelled
              </p>
            )}
            {showScheduleConflict && (
              <p
                role="status"
                className="border-l-2 border-warning pl-3 text-sm font-medium text-warning-foreground"
              >
                Overlaps with another shift on your schedule
              </p>
            )}
          </React.Fragment>
        )}
        <AsideDivider />
      </AsideHeader>
      <AsideBody key={coverageId}>
        {failed ? (
          <AsideError
            onRetry={unavailable ? undefined : () => void refetch()}
          />
        ) : !request ? (
          <AsideSkeletonBody />
        ) : (
          <>
            <AsideSection>
              <AsideSectionHeader>
                <AsideSectionTitle>Shift details</AsideSectionTitle>
                <AsideSectionActions>
                  {
                    <WithPermission
                      permissions={{ permission: { shifts: ["view"] } }}
                    >
                      <Button
                        variant="link-primary"
                        render={
                          <Link
                            href={{
                              pathname: "/schedule",
                              query: {
                                date: request.shift.startAt
                                  .toZonedDateTimeISO(timeZone)
                                  .toPlainDate()
                                  .toString(),
                                shiftId: request.shift.id,
                              },
                            }}
                          />
                        }
                      >
                        View shift <ArrowRight aria-hidden />
                      </Button>
                    </WithPermission>
                  }
                </AsideSectionActions>
              </AsideSectionHeader>
              <AsideSectionContent>
                <ShiftFacts shift={request.shift} />
              </AsideSectionContent>
            </AsideSection>
            <AsideSection>
              <AsideSectionHeader>
                <AsideSectionTitle>Coverage request</AsideSectionTitle>
              </AsideSectionHeader>
              <AsideSectionContent>
                <CoverageTimeline
                  request={{
                    ...request,
                    coveredByVolunteer: request.coveringVolunteer,
                  }}
                  phase={phase}
                  cancelled={request.shift.canceled}
                  reason={
                    <WithPermission
                      permissions={{ permission: { shifts: ["view-all"] } }}
                    >
                      <div className="mt-1 flex flex-col gap-5">
                        {"category" in request && (
                          <AsideNote
                            label="Reason"
                            text={CoverageRequestCategory.getName(
                              request.category,
                            )}
                          />
                        )}
                        {hasDetails && (
                          <AsideNote label="Details" text={request.details} />
                        )}
                        {hasComments && (
                          <AsideNote
                            label="Additional comments"
                            text={request.comments}
                          />
                        )}
                      </div>
                    </WithPermission>
                  }
                  action={
                    !isOnShift && (
                      <WithPermission
                        permissions={{ permission: { coverage: ["fill"] } }}
                      >
                        <FillCoverageButton
                          item={request}
                          tooltipAlign="start"
                        />
                      </WithPermission>
                    )
                  }
                />
              </AsideSectionContent>
            </AsideSection>
            <ShiftRoster
              instructors={request.shift.instructors}
              volunteers={request.shift.volunteers}
              replacement={
                (request.status === "resolved" ||
                  request.status === "cancelled") &&
                request.coveringVolunteer
                  ? {
                      original: request.requestingVolunteer,
                      cover: request.coveringVolunteer,
                    }
                  : undefined
              }
            />
          </>
        )}
      </AsideBody>
    </Aside>
  );
}

export function CoverageAside() {
  const { selectedCoverageId, orderedIds, openAsideFor } = useCoveragePage();

  return (
    <CoverageAsideById
      coverageId={selectedCoverageId}
      orderedIds={orderedIds}
      onSelectCoverage={openAsideFor}
    />
  );
}
