"use client";
import { Badge } from "@/components/ui/badge";

import { SimpleTooltip } from "@/components/ui/tooltip";
import { useMemo } from "react";

import {
  AsideBody,
  AsideClampedText,
  AsideContainer,
  AsideDescription,
  AsideDetailRow,
  AsideHeader,
  AsideListField,
  AsideLoadError,
  AsideLocationRow,
  AsideSection,
  AsideSectionLabel,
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
import { BarChart3, SquarePen } from "lucide-react";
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
            <WithPermission
              permissions={{ permission: { classes: ["prefer"] } }}
            >
              <StarClassButton size="icon-sm" classId={classData.id} />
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
        <AsideSection className="gap-3">
          {classData.lowerLevel != null && classData.upperLevel != null && (
            <AsideDetailRow icon={BarChart3} label="Level">
              {classData.lowerLevel === classData.upperLevel
                ? `Level ${classData.lowerLevel}`
                : `Levels ${classData.lowerLevel}–${classData.upperLevel}`}
            </AsideDetailRow>
          )}
          <AsideLocationRow
            location={classData.location}
            locationType={classData.locationType}
          />
        </AsideSection>

        <Separator />

        <AsideSection className="gap-2">
          <AsideSectionLabel>About</AsideSectionLabel>
          <AsideClampedText text={classData.description} />
        </AsideSection>

        <Separator />

        <AsideSection className="gap-3">
          <AsideSectionLabel count={scheduleViews.length}>
            Schedule
          </AsideSectionLabel>
          {!scheduleViews.length && (
            <p className="text-muted-foreground">No schedules yet</p>
          )}
          {scheduleViews.map(
            (
              { id, time, dates, frequency, instructors, volunteers },
              index,
            ) => (
              <React.Fragment key={id}>
                {index > 0 && <Separator className="my-2" />}

                <section className="space-y-1">
                  <div className="mb-2 space-y-0.5">
                    <TypographyTitle className="block">{dates}</TypographyTitle>
                    <p className="text-sm text-muted-foreground">
                      {[frequency, time].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  <AsideListField
                    label="Instructors"
                    meta={
                      instructors.length > 0 && (
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {instructors.length}
                        </span>
                      )
                    }
                  >
                    <UserList
                      users={instructors}
                      emptyLabel="No instructors assigned"
                    />
                  </AsideListField>

                  <WithPermission
                    permissions={{ permission: { classes: ["update"] } }}
                  >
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
                        users={volunteers}
                        emptyLabel="No volunteers assigned"
                      />
                    </AsideListField>
                  </WithPermission>
                </section>
              </React.Fragment>
            ),
          )}
        </AsideSection>
      </AsideBody>
    </AsideContainer>
  );
}
