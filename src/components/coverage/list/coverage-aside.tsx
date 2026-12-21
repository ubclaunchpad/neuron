"use client";

import Link from "next/link";
import { coveragePhase, coverageBadges } from "../detail-status";
import { CoverageTimeline } from "@/components/coverage/coverage-timeline";
import { ArrowRight, CalendarCheck } from "lucide-react";

import {
  AsideBody,
  AsideContainer,
  AsideHeader,
  AsideLoadError,
  AsideNote,
  AsideNavigation,
  AsideSection,
} from "@/components/aside";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SkeletonAside } from "@/components/ui/skeleton";
import { WithPermission } from "@/components/utils/with-permission";
import {
  ShiftClassTitle,
  ShiftFacts,
  ShiftRoster,
} from "@/components/schedule/detail-roster";
import { useCurrentTime } from "@/hooks/use-current-time";
import { CoverageRequestCategory } from "@/models/api/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { clientApi } from "@/trpc/client";
import { useCoveragePage } from "./coverage-page-context";

export function CoverageAside() {
  const { selectedCoverageId, orderedIds, openAsideFor } = useCoveragePage();
  const now = useCurrentTime();
  const { user } = useAuth();

  const {
    data: request,
    isLoading: isLoadingCoverage,
    isError,
    refetch,
  } = clientApi.coverage.byId.useQuery(
    { coverageRequestId: selectedCoverageId ?? "" },
    {
      enabled: !!selectedCoverageId,
      meta: { suppressToast: true },
    },
  );

  if (isError && !request)
    return <AsideLoadError onRetry={() => void refetch()} />;

  if (isLoadingCoverage || !request) {
    return <SkeletonAside />;
  }

  const { shift, requestingVolunteer } = request;
  const isOwnRequest = user?.id === requestingVolunteer.id;
  const started = now.epochMilliseconds >= shift.startAt.epochMilliseconds;
  const phase = coveragePhase(request.status, started, !!shift.canceled);
  const badge = coverageBadges[phase];
  const hasDetails = "details" in request && request.details !== "";
  const hasComments = "comments" in request && !!request.comments;

  return (
    <AsideContainer key={request.id}>
      <AsideHeader
        status={
          <Badge variant="compact" color={badge.color}>
            {badge.label}
          </Badge>
        }
        nav={
          <AsideNavigation
            ids={orderedIds}
            selected={request.id}
            onSelect={openAsideFor}
            itemLabel="request"
          />
        }
      >
        <ShiftClassTitle course={shift.class} />
      </AsideHeader>

      <AsideBody>
        <AsideSection
          title="Shift details"
          trailing={
            <WithPermission permissions={{ permission: { shifts: ["view"] } }}>
              <Button
                variant="link-primary"
                render={
                  <Link
                    href={{
                      pathname: "/schedule",
                      query: { date: shift.date, shiftId: shift.id },
                    }}
                  />
                }
              >
                View shift <ArrowRight aria-hidden className="size-3.5" />
              </Button>
            </WithPermission>
          }
        >
          <ShiftFacts shift={shift} />
        </AsideSection>
        <AsideSection title="Coverage request">
          <CoverageTimeline
            request={{
              ...request,
              coveredByVolunteer: request.coveringVolunteer,
            }}
            phase={phase}
            reason={
              <WithPermission
                permissions={{ permission: { shifts: ["view-all"] } }}
              >
                <div className="mt-1 flex flex-col gap-5">
                  {"category" in request && (
                    <AsideNote
                      label="Reason"
                      text={CoverageRequestCategory.getName(request.category)}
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
              <>
                {!isOwnRequest &&
                  !shift.volunteers.some((v) => v.id === user?.id) && (
                    <WithPermission
                      permissions={{ permission: { coverage: ["fill"] } }}
                    >
                      <FillCoverageButton item={request}>
                        <CalendarCheck aria-hidden />
                        Take shift
                      </FillCoverageButton>
                    </WithPermission>
                  )}
                {isOwnRequest && (
                  <WithPermission
                    permissions={{ permission: { coverage: ["request"] } }}
                  >
                    <WithdrawCoverageButton item={request} variant="outline" />
                  </WithPermission>
                )}
              </>
            }
          />
        </AsideSection>
        <ShiftRoster
          instructors={shift.instructors}
          volunteers={shift.volunteers}
          replacement={
            request.status === "resolved" && request.coveringVolunteer
              ? {
                  original: requestingVolunteer,
                  cover: request.coveringVolunteer,
                }
              : undefined
          }
        />
      </AsideBody>
    </AsideContainer>
  );
}
