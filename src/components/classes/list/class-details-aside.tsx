"use client";
import { Badge } from "@/components/ui/badge";

import { SimpleTooltip } from "@/components/ui/tooltip";
import { useMemo } from "react";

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
} from "@/components/aside";
import { useClassesPage } from "@/components/classes/list/class-list-view";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { WithPermission } from "@/components/utils/with-permission";
import {
  formatCompressedDateList,
  formatTimeRange,
  getFrequencyLabel,
  weekdayLabel,
} from "@/lib/schedule-fmt";
import { clientApi } from "@/trpc/client";
import { SquarePen } from "lucide-react";
import Link from "next/link";
import React from "react";
import { TypographyTitle } from "../../ui/typography";
import { DeleteClassButton } from "../primitives/delete-class-button";
import { PublishClassButton } from "../primitives/publish-class-button";
import { StarClassButton } from "../primitives/star-class-button";
import { UserList } from "@/components/users/user-list";
import { SkeletonAside } from "@/components/ui/skeleton";

export function ClassDetailsAside() {
  const { selectedClassId, closeAside } = useClassesPage();

  const {
    data: classData,
    isPending: isLoadingClassData,
    isError,
    refetch,
  } = clientApi.class.byId.useQuery(
    { classId: selectedClassId ?? "" },
    {
      enabled: !!selectedClassId,
      meta: { suppressToast: true },
    },
  );

  const scheduleViews = useMemo(() => {
    return (classData?.schedules ?? []).map((s) => ({
      id: s.id,
      time: formatTimeRange(s.localStartTime, s.localEndTime),
      dates:
        s.rule.type === "single"
          ? formatCompressedDateList(s.rule.extraDates)
          : weekdayLabel(s.rule.weekday, "long") + "s",
      frequency: getFrequencyLabel(s.rule),
      instructors: (s.instructors ?? []).map((i) => ({
        fullName: `${i.name} ${i.lastName}`,
        ...i,
      })),
      volunteers: (s.volunteers ?? []).map((v) => ({
        fullName: `${v.name} ${v.lastName}`,
        ...v,
      })),
    }));
  }, [classData?.schedules]);

  if (isError && !classData)
    return <AsideLoadError onRetry={() => void refetch()} />;

  if (isLoadingClassData || !classData) {
    return <SkeletonAside />;
  }

  return (
    <AsideContainer key={classData.id}>
      <AsideHeader
        status={
          <Badge
            variant="colored"
            color={classData.published ? "success" : "muted"}
          >
            {classData.published ? "Published" : "Draft"}
          </Badge>
        }
        actions={
          <>
            <WithPermission
              permissions={{ permission: { classes: ["prefer"] } }}
            >
              <StarClassButton size="icon" classId={classData.id} />
            </WithPermission>
            <WithPermission
              permissions={{ permission: { classes: ["create"] } }}
            >
              <SimpleTooltip content="Edit class">
                <Button
                  variant="ghost-muted"
                  size="icon-sm"
                  render={
                    <Link
                      href={{
                        pathname: "/classes/edit",
                        query: { class: classData.id },
                      }}
                    />
                  }
                >
                  <SquarePen />
                  <span className="sr-only">Edit</span>
                </Button>
              </SimpleTooltip>
            </WithPermission>
            {!classData.published && (
              <SimpleTooltip
                content={scheduleViews.length ? "Publish class" : undefined}
              >
                <PublishClassButton
                  size="icon-sm"
                  variant="ghost-muted"
                  classId={classData.id}
                  hasSchedules={scheduleViews.length > 0}
                />
              </SimpleTooltip>
            )}
            <SimpleTooltip content="Delete class">
              <DeleteClassButton
                size="icon-sm"
                classId={classData.id}
                classLabel={classData.name}
                onSuccess={() => closeAside()}
              />
            </SimpleTooltip>
          </>
        }
      >
        <AsideTitle>{classData.name}</AsideTitle>
        <AsideDescription>
          {classData.category}
          {classData.subcategory && " · "}
          {classData.subcategory}
        </AsideDescription>
      </AsideHeader>

      <AsideBody>
        <AsideSection>
          <AsideSectionContent>
            <AsideField inline={false}>
              <AsideFieldLabel>About</AsideFieldLabel>
              <AsideFieldContent>
                {classData.description?.trim()
                  ? classData.description
                  : "No description"}
              </AsideFieldContent>
            </AsideField>
          </AsideSectionContent>
        </AsideSection>

        <Separator />

        <AsideSection>
          <AsideFieldLabel>Schedule</AsideFieldLabel>
          {!scheduleViews.length && (
            <p className="text-muted-foreground">No schedules yet</p>
          )}
          {scheduleViews.map(
            (
              { id, time, dates, frequency, instructors, volunteers },
              index,
            ) => (
              <React.Fragment key={id}>
                {index > 0 && <Separator />}

                <AsideSectionContent>
                  <div className="space-y-0.5">
                    <TypographyTitle>{dates}</TypographyTitle>
                    <span className="block text-sm text-muted-foreground">
                      {frequency}
                      {!!frequency && " · "}
                      {time}
                    </span>
                  </div>

                  <AsideField inline={false}>
                    <AsideFieldLabel>Instructors</AsideFieldLabel>
                    <AsideFieldContent>
                      <UserList
                        users={instructors}
                        emptyLabel="No instructors assigned"
                      />
                    </AsideFieldContent>
                  </AsideField>

                  <WithPermission
                    permissions={{ permission: { classes: ["update"] } }}
                  >
                    <AsideField inline={false}>
                      <AsideFieldLabel>Volunteers</AsideFieldLabel>
                      <AsideFieldContent>
                        <UserList
                          users={volunteers}
                          emptyLabel="No volunteers assigned"
                        />
                      </AsideFieldContent>
                    </AsideField>
                  </WithPermission>
                </AsideSectionContent>
              </React.Fragment>
            ),
          )}
        </AsideSection>
      </AsideBody>
    </AsideContainer>
  );
}
