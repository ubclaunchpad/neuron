"use client";

import {
  AsideBody,
  AsideLoadError,
  AsideContainer,
  AsideDescription,
  AsideField,
  AsideFieldContent,
  AsideFieldLabel,
  AsideHeader,
  AsideSection,
  AsideSectionContent,
  AsideTitle,
  AsideFooter,
} from "@/components/aside";
import { Badge } from "@/components/ui/badge";
import { WithPermission } from "@/components/utils/with-permission";
import { CoverageRequestCategory, CoverageStatus } from "@/models/api/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCoveragePage } from "./coverage-page-context";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";
import { UserList } from "@/components/users/user-list";
import { Button } from "@/components/ui/button";
import { formatDate, formatTimeRange } from "@/lib/date-format";
import { clientApi } from "@/trpc/client";
import { SkeletonAside } from "@/components/ui/skeleton";

export function CoverageAside() {
  const { selectedCoverageId, goToNext, goToPrev, hasNext, hasPrev } =
    useCoveragePage();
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

  const shiftDate = formatDate(coverageRequestData.shift.startAt);
  const shiftTimeRange = formatTimeRange(
    coverageRequestData.shift.startAt,
    coverageRequestData.shift.endAt,
  );
  const requestedOn = formatDate(coverageRequestData.requestedAt);

  const instructors = coverageRequestData.shift.instructors;
  const requestingVolunteer = coverageRequestData.requestingVolunteer;
  const volunteers = coverageRequestData.shift.volunteers;

  return (
    <AsideContainer key={coverageRequestData.id}>
      <AsideHeader
        status={
          <Badge
            variant="colored"
            color={
              coverageRequestData.status === CoverageStatus.resolved
                ? "success"
                : coverageRequestData.status === CoverageStatus.open
                  ? "info"
                  : "muted"
            }
          >
            {coverageRequestData.status === CoverageStatus.open
              ? "Open"
              : coverageRequestData.status === CoverageStatus.resolved
                ? "Fulfilled"
                : "Withdrawn"}
          </Badge>
        }
      >
        <AsideTitle>{coverageRequestData.shift.class.name}</AsideTitle>
        <AsideDescription>
          {shiftDate} · {shiftTimeRange}
        </AsideDescription>
      </AsideHeader>
      <AsideBody>
        <AsideSection>
          <AsideSectionContent>
            <AsideField inline={false}>
              <AsideFieldLabel>
                Instructor{instructors.length === 1 ? "" : "s"}
              </AsideFieldLabel>
              <AsideFieldContent className="w-auto">
                <UserList
                  users={instructors.map((instructor) => ({
                    id: instructor.id,
                    fullName: `${instructor.name} ${instructor.lastName}`,
                    email: instructor.email,
                    image: "image" in instructor ? instructor.image : null,
                  }))}
                  emptyLabel="No instructors assigned"
                />
              </AsideFieldContent>
            </AsideField>
          </AsideSectionContent>

          <AsideSectionContent>
            <AsideField inline={false}>
              <AsideFieldLabel>Volunteers</AsideFieldLabel>
              <AsideFieldContent>
                <UserList
                  users={volunteers.map((volunteer) => ({
                    id: volunteer.id,
                    fullName: `${volunteer.name} ${volunteer.lastName}`,
                    email: volunteer.email,
                    image: "image" in volunteer ? volunteer.image : null,
                  }))}
                  emptyLabel="No volunteers assigned"
                />
              </AsideFieldContent>
            </AsideField>
          </AsideSectionContent>

          <AsideSectionContent>
            <AsideField inline={false}>
              <AsideFieldLabel>Requested by</AsideFieldLabel>
              <AsideFieldContent>
                <UserList
                  users={[
                    {
                      id: requestingVolunteer.id,
                      fullName: `${requestingVolunteer.name} ${requestingVolunteer.lastName}`,
                      email: requestingVolunteer.email,
                      image:
                        "image" in requestingVolunteer
                          ? requestingVolunteer.image
                          : null,
                    },
                  ]}
                  emptyLabel="Requesting volunteer not found"
                />
              </AsideFieldContent>
            </AsideField>

            <AsideField inline>
              <AsideFieldLabel>Requested on</AsideFieldLabel>
              <AsideFieldContent>{requestedOn}</AsideFieldContent>
            </AsideField>

            <WithPermission
              permissions={{ permission: { shifts: ["view-all"] } }}
            >
              {"category" in coverageRequestData && (
                <AsideField inline>
                  <AsideFieldLabel>Reason for Request</AsideFieldLabel>
                  <AsideFieldContent className="w-auto font-semibold">
                    {CoverageRequestCategory.getName(
                      coverageRequestData.category,
                    )}
                  </AsideFieldContent>
                </AsideField>
              )}

              {"details" in coverageRequestData &&
                coverageRequestData.details !== "" && (
                  <AsideField inline={false}>
                    <AsideFieldLabel>Reason Details</AsideFieldLabel>
                    <AsideFieldContent className="w-auto">
                      {coverageRequestData.details}
                    </AsideFieldContent>
                  </AsideField>
                )}

              {"comments" in coverageRequestData &&
                coverageRequestData.comments && (
                  <AsideField inline={false}>
                    <AsideFieldLabel>Additional Comments</AsideFieldLabel>
                    <AsideFieldContent className="w-auto">
                      {coverageRequestData.comments}
                    </AsideFieldContent>
                  </AsideField>
                )}
            </WithPermission>
          </AsideSectionContent>
        </AsideSection>
      </AsideBody>
      <AsideFooter>
        {coverageRequestData.status === CoverageStatus.open && (
          <>
            {user?.id !== coverageRequestData.requestingVolunteer.id && (
              <WithPermission
                permissions={{ permission: { coverage: ["fill"] } }}
              >
                <FillCoverageButton item={coverageRequestData} />
              </WithPermission>
            )}

            {user?.id === coverageRequestData.requestingVolunteer.id && (
              <WithPermission
                permissions={{ permission: { coverage: ["request"] } }}
              >
                <WithdrawCoverageButton item={coverageRequestData} />
              </WithPermission>
            )}
          </>
        )}

        <div className="flex gap-2">
          <Button
            variant="ghost"
            aria-label="Previous request"
            disabled={!hasPrev}
            onClick={() => goToPrev()}
          >
            <ChevronLeft></ChevronLeft>
          </Button>
          <Button
            variant="ghost"
            aria-label="Next request"
            disabled={!hasNext}
            onClick={() => goToNext()}
          >
            <ChevronRight></ChevronRight>
          </Button>
        </div>
      </AsideFooter>
    </AsideContainer>
  );
}
