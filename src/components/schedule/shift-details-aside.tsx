"use client";

import Link from "next/link";

import {
  AsideBody,
  AsideLoadError,
  AsideContainer,
  AsideDescription,
  AsideField,
  AsideFieldContent,
  AsideFieldLabel,
  AsideHeader,
  AsideFooter,
  AsideSection,
  AsideSectionContent,
  AsideTitle,
} from "@/components/aside";
import { Button } from "@/components/ui/button";
import { UserList } from "@/components/users/user-list";
import { formatTimeRange, formatWeekdayDate } from "@/lib/date-format";
import { clientApi } from "@/trpc/client";
import { Video } from "lucide-react";
import type { Route } from "next";
import { CancelShiftButton } from "./cancel-shift-button";
import { useSchedulePage } from "./schedule-page-context";
import { WithPermission } from "../utils/with-permission";
import { CheckInButton } from "./check-in-button";
import { RequestCoverageButton } from "./request-coverage-button";
import { ShiftStatusBadge } from "./shift-status-badge";
import { SkeletonAside } from "../ui/skeleton";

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

  const instructors = "instructors" in shift ? shift.instructors : [];
  const volunteers = "volunteers" in shift ? shift.volunteers : [];

  return (
    <AsideContainer key={shift.id}>
      <AsideHeader status={<ShiftStatusBadge status={shift.status} />}>
        <AsideTitle>{shift.class.name}</AsideTitle>
        <AsideDescription>
          {formatWeekdayDate(shift.startAt)} ·{" "}
          {formatTimeRange(shift.startAt, shift.endAt)}
        </AsideDescription>
      </AsideHeader>

      <AsideBody>
        <AsideSection>
          <AsideSectionContent>
            <AsideField inline={false}>
              <AsideFieldLabel>
                Instructor{instructors.length === 1 ? "" : "s"}
              </AsideFieldLabel>
              <AsideFieldContent>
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

            <AsideField inline={false}>
              <AsideFieldLabel>Volunteers</AsideFieldLabel>
              <AsideFieldContent>
                <UserList
                  users={volunteers.map((volunteer) => ({
                    id: volunteer.id,
                    fullName: `${volunteer.name} ${volunteer.lastName}`,
                    email: volunteer.email,
                    image: "image" in volunteer ? volunteer.image : null,
                    subtitle:
                      "coveringFor" in volunteer && volunteer.coveringFor
                        ? `Covering for ${volunteer.coveringFor.name} ${volunteer.coveringFor.lastName}`
                        : undefined,
                  }))}
                  emptyLabel="No volunteers assigned"
                />
              </AsideFieldContent>
            </AsideField>
          </AsideSectionContent>

          <AsideSectionContent>
            <AsideField inline>
              <AsideFieldLabel>Location</AsideFieldLabel>
              <AsideFieldContent>
                {shift.class.location ? (
                  shift.class.locationType === "MeetingLink" ? (
                    <Button
                      className="cursor-pointer"
                      variant="outline"
                      render={
                        <Link
                          href={shift.class.location as Route}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      }
                    >
                      <Video /> Join Class
                    </Button>
                  ) : (
                    <span>{shift.class.location}</span>
                  )
                ) : (
                  <span>No meeting link</span>
                )}
              </AsideFieldContent>
            </AsideField>

            <AsideField inline={false}>
              <AsideFieldLabel>Description</AsideFieldLabel>
              <AsideFieldContent className="text-sm">
                {shift.class.description ?? "No description available."}
              </AsideFieldContent>
            </AsideField>
          </AsideSectionContent>
        </AsideSection>
      </AsideBody>
      <AsideFooter>
        <WithPermission permissions={{ permission: { shifts: ["cancel"] } }}>
          <CancelShiftButton shift={shift} />
        </WithPermission>
        <WithPermission permissions={{ permission: { shifts: ["check-in"] } }}>
          <CheckInButton shift={shift} />
          <RequestCoverageButton shift={shift} />
        </WithPermission>
      </AsideFooter>
    </AsideContainer>
  );
}
