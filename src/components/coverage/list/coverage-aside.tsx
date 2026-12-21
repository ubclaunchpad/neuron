"use client";

import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";

import {
  AsideBody,
  AsideContainer,
  AsideDescription,
  AsideHeader,
  AsideLoadError,
  AsideNote,
  AsideSection,
  AsideTitle,
} from "@/components/aside";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SkeletonAside } from "@/components/ui/skeleton";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { WithPermission } from "@/components/utils/with-permission";
import {
  CoverageTimeline,
  ShiftFacts,
  ShiftRoster,
} from "@/components/schedule/detail-roster";
import { useCurrentTime } from "@/hooks/use-current-time";
import { CoverageRequestCategory, CoverageStatus } from "@/models/api/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { clientApi } from "@/trpc/client";
import { useCoveragePage } from "./coverage-page-context";

export function CoverageAside() {
  const { selectedCoverageId, goToNext, goToPrev, hasNext, hasPrev } =
    useCoveragePage();
  const now = useCurrentTime();
  const { user } = useAuth();

  const {
    data: coverageRequestData,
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

  if (isError && !coverageRequestData)
    return <AsideLoadError onRetry={() => void refetch()} />;

  if (isLoadingCoverage || !coverageRequestData) {
    return <SkeletonAside />;
  }

  const request = coverageRequestData;
  const { shift, requestingVolunteer } = request;
  const isOwnRequest = user?.id === requestingVolunteer.id;
  const started = now.epochMilliseconds >= shift.startAt.epochMilliseconds;
  const expired = request.status === "open" && (started || shift.canceled);
  const hasDetails = "details" in request && request.details !== "";
  const hasComments = "comments" in request && !!request.comments;

  return (
    <AsideContainer key={request.id}>
      <AsideHeader
        status={
          <Badge
            variant="compact"
            color={
              expired
                ? "muted"
                : request.status === CoverageStatus.resolved
                  ? "success"
                  : request.status === CoverageStatus.open
                    ? "info"
                    : "muted"
            }
          >
            {expired
              ? shift.canceled
                ? "Cancelled"
                : "Not covered"
              : request.status === CoverageStatus.open
                ? "Open"
                : request.status === CoverageStatus.resolved
                  ? "Fulfilled"
                  : "Withdrawn"}
          </Badge>
        }
        nav={
          <>
            <SimpleTooltip content="Previous request">
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Previous request"
                disabled={!hasPrev}
                onClick={() => goToPrev()}
              >
                <ChevronLeft />
              </Button>
            </SimpleTooltip>
            <SimpleTooltip content="Next request">
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Next request"
                disabled={!hasNext}
                onClick={() => goToNext()}
              >
                <ChevronRight />
              </Button>
            </SimpleTooltip>
          </>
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
        <AsideSection title="Coverage request">
          <CoverageTimeline
            request={{
              ...request,
              coveredByVolunteer: request.coveringVolunteer,
            }}
            started={started}
            cancelled={!!shift.canceled}
            reason={
              <WithPermission
                permissions={{ permission: { shifts: ["view-all"] } }}
              >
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
        {shift.class.description && (
          <details>
            <summary className="cursor-pointer font-display font-semibold text-muted-foreground">
              About
            </summary>
            <p className="mt-2 whitespace-pre-line">
              {shift.class.description}
            </p>
          </details>
        )}
      </AsideBody>
    </AsideContainer>
  );
}
