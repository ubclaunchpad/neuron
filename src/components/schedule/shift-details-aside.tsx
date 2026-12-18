"use client";

import {
  AsideBody,
  AsideClampedText,
  AsideContainer,
  AsideDescription,
  AsideFooter,
  AsideHeader,
  AsideListField,
  AsideLoadError,
  AsideLocationRow,
  AsideSection,
  AsideSectionLabel,
  AsideTitle,
} from "@/components/aside";
import { Separator } from "@/components/ui/separator";
import { UserList } from "@/components/users/user-list";
import { formatTimeRange, formatWeekdayDate } from "@/lib/date-format";
import { clientApi } from "@/trpc/client";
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
        <AsideSection className="gap-3">
          <AsideLocationRow
            location={shift.class.location}
            locationType={shift.class.locationType}
          />
        </AsideSection>

        <Separator />

        <AsideSection className="gap-2">
          <AsideSectionLabel>About</AsideSectionLabel>
          <AsideClampedText
            text={shift.class.description}
            emptyLabel="No description available."
          />
        </AsideSection>

        <Separator />

        <AsideSection className="gap-1">
          <AsideListField
            label={`Instructor${instructors.length === 1 ? "" : "s"}`}
            meta={
              instructors.length > 0 && (
                <span className="text-sm tabular-nums text-muted-foreground">
                  {instructors.length}
                </span>
              )
            }
          >
            <UserList
              users={instructors.map((instructor) => ({
                id: instructor.id,
                fullName: `${instructor.name} ${instructor.lastName}`,
                email: instructor.email,
                image: "image" in instructor ? instructor.image : null,
              }))}
              emptyLabel="No instructors assigned"
            />
          </AsideListField>

          <AsideListField
            label="Volunteers"
            meta={
              volunteers.length > 0 && (
                <span className="text-sm tabular-nums text-muted-foreground">
                  {volunteers.length}
                </span>
              )
            }
          >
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
          </AsideListField>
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
