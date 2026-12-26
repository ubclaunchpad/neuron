"use client";

import * as React from "react";
import { AsideLocationFact } from "@/components/aside-location-fact";
import { Ellipsis, Link2, SquarePen, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { useClipboard } from "@/hooks/use-clipboard";
import { usePermission } from "@/hooks/use-permission";
import { useDeleteClass } from "../primitives/delete-class-button";
import { useState, useMemo, useEffect } from "react";

import {
  AsideNavigation,
  AsideClampedText,
  AsideDescription,
  AsideFact,
  AsideFacts,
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
  AsidePeople,
  AsideSection,
  AsideSectionHeader,
  AsideSectionTitle,
  AsideSectionCount,
  AsideSectionContent,
  AsideTitle,
} from "@/components/aside";
import { useClassesPage } from "@/components/classes/list/classes-page-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { WithPermission } from "@/components/utils/with-permission";
import { monthDay } from "../day-labels";
import {
  formatCompressedDateList,
  formatTimeRange,
  getFrequencyLabel,
  weekdayLabel,
} from "@/lib/schedule-fmt";
import { fullName } from "@/lib/full-name";
import { clientApi } from "@/trpc/client";
import { classTimeZoneSuffix } from "@/lib/time-zone";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { isUnavailable } from "@/trpc/error-message";

import { PublishClassButton } from "../primitives/publish-class-button";
import { StarClassButton } from "../primitives/star-class-button";

export function ClassDetailsAside() {
  const { selectedClassId, closeAside, openAsideFor, orderedIds } =
    useClassesPage();

  const {
    data: classData,
    error,
    isError,
    refetch,
  } = clientApi.class.byId.useQuery(
    { classId: selectedClassId ?? "" },
    {
      enabled: !!selectedClassId,
      meta: { suppressToast: true },
    },
  );

  const timeZone = useDisplayTimeZone();
  const scheduleViews = useMemo(() => {
    const schedules = classData?.schedules ?? [];
    // A schedule that ran its course only matters once they all have.
    const running = schedules.filter((s) => !s.ended);
    return (running.length ? running : schedules).map((s) => ({
      id: s.id,
      time:
        formatTimeRange(s.localStartTime, s.localEndTime) +
        classTimeZoneSuffix(s.tzid, timeZone),
      dates:
        s.rule.type === "single"
          ? formatCompressedDateList(s.rule.extraDates) || "No dates"
          : weekdayLabel(s.rule.weekday, "long") + "s",
      frequency: getFrequencyLabel(s.rule),
      left: s.ended
        ? "No shifts left"
        : s.until && `until ${monthDay(s.until)}`,
      instructors: (s.instructors ?? []).map((i) => ({
        fullName: fullName(i),
        ...i,
      })),
      volunteers: (s.volunteers ?? []).map((v) => ({
        fullName: fullName(v),
        ...v,
      })),
    }));
  }, [classData?.schedules, timeZone]);

  const unavailable = isUnavailable(error?.data?.code);
  const failed = unavailable || (isError && !classData);
  const loading = !classData && !failed;
  const levels =
    classData?.lowerLevel == null || classData.upperLevel == null
      ? null
      : classData.lowerLevel === classData.upperLevel
        ? String(classData.lowerLevel)
        : `${classData.lowerLevel}–${classData.upperLevel}`;

  return (
    <Aside aria-busy={loading || undefined}>
      <AsideHeader>
        <AsideControls>
          {loading ? (
            <AsideSkeletonStatus />
          ) : (
            !failed &&
            classData && (
              <WithPermission
                permissions={{ permission: { classes: ["update"] } }}
              >
                <Badge
                  variant="compact"
                  color={classData.published ? "success" : "muted"}
                >
                  {classData.published ? "Published" : "Draft"}
                </Badge>
              </WithPermission>
            )
          )}
          <AsideActions>
            <AsideControlGroup>
              {!failed && classData && (
                <React.Fragment key={selectedClassId}>
                  {
                    <ClassTools
                      id={classData.id}
                      name={classData.name}
                      published={classData.published}
                      hasSchedules={scheduleViews.length > 0}
                      onDelete={closeAside}
                    />
                  }
                </React.Fragment>
              )}
              <AsideNavigation
                ids={orderedIds}
                selected={selectedClassId ?? ""}
                onSelect={openAsideFor}
                itemLabel="class"
              />
            </AsideControlGroup>
            <AsideClose />
          </AsideActions>
        </AsideControls>
        <AsideHeading key={`heading-${selectedClassId}`}>
          {loading ? (
            <AsideSkeletonHeading />
          ) : (
            !failed &&
            classData && (
              <>
                <AsideTitle>{classData.name}</AsideTitle>
                <AsideDescription>
                  {[classData.category, classData.subcategory]
                    .filter(Boolean)
                    .join(" · ")}
                </AsideDescription>
              </>
            )
          )}
        </AsideHeading>

        <AsideDivider />
      </AsideHeader>
      <AsideBody key={selectedClassId}>
        {failed ? (
          <AsideError
            onRetry={unavailable ? undefined : () => void refetch()}
          />
        ) : !classData ? (
          <AsideSkeletonBody />
        ) : (
          <>
            <AsideFacts>
              {levels && <AsideFact label="Level">{levels}</AsideFact>}
              <AsideLocationFact
                location={classData.location}
                locationType={classData.locationType}
              />
            </AsideFacts>
            <AsideSection>
              <AsideSectionHeader>
                <AsideSectionTitle>About</AsideSectionTitle>
              </AsideSectionHeader>
              <AsideSectionContent>
                <AsideClampedText text={classData.description} />
              </AsideSectionContent>
            </AsideSection>
            <AsideSection>
              <AsideSectionHeader>
                <AsideSectionTitle>Schedule</AsideSectionTitle>
                {!!scheduleViews.length && (
                  <AsideSectionCount>{scheduleViews.length}</AsideSectionCount>
                )}
              </AsideSectionHeader>
              <AsideSectionContent>
                {!scheduleViews.length && (
                  <p className="text-muted-foreground">No schedules yet</p>
                )}
                {scheduleViews.length > 0 && (
                  <ul className="flex flex-col gap-5">
                    {scheduleViews.map(
                      ({
                        id,
                        time,
                        dates,
                        frequency,
                        left,
                        instructors,
                        volunteers,
                      }) => (
                        <li key={id} className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-4 leading-5">
                            <h4 className="font-display font-semibold">
                              {dates}
                            </h4>
                            <span className="shrink-0 text-muted-foreground">
                              {[frequency, time, left]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                          <div className="flex flex-col gap-5">
                            <AsidePeople
                              label="Instructors"
                              users={instructors}
                              emptyLabel="No instructors assigned"
                            />
                            <WithPermission
                              permissions={{
                                permission: { classes: ["update"] },
                              }}
                            >
                              <AsidePeople
                                label="Volunteers"
                                users={volunteers}
                                emptyLabel="No volunteers assigned"
                              />
                            </WithPermission>
                          </div>
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </AsideSectionContent>
            </AsideSection>
          </>
        )}
      </AsideBody>
    </Aside>
  );
}

function ClassTools({
  id,
  name,
  published,
  hasSchedules,
  onDelete,
}: {
  id: string;
  name: string;
  published: boolean;
  hasSchedules: boolean;
  onDelete: () => void;
}) {
  const clipboard = useClipboard();
  const canPublish = usePermission({ permission: { classes: ["create"] } });
  const [menuOpen, setMenuOpen] = useState(false);
  const [justPublished, setJustPublished] = useState(false);
  useEffect(() => {
    if (!justPublished || menuOpen) return;
    const timer = setTimeout(() => {
      setJustPublished(false);
    }, 1100);
    return () => clearTimeout(timer);
  }, [justPublished, menuOpen]);
  const [deleting, setDeleting] = useState(false);
  const remove = useDeleteClass();
  const edit = (
    <Link href={{ pathname: "/classes/edit", query: { class: id } }} />
  );
  async function copy() {
    const url = new URL("/classes", window.location.origin);
    url.searchParams.set("classId", id);
    const result = await clipboard.copy(url.href);
    if (result.success) toast.success("Link copied");
    else toast.error("Unable to copy link");
  }
  return (
    <>
      <WithPermission permissions={{ permission: { classes: ["prefer"] } }}>
        <StarClassButton size="icon-sm" classId={id} />
      </WithPermission>
      {!canPublish || (published && !justPublished) ? (
        <>
          <SimpleTooltip content="Copy link">
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="Copy link"
              onClick={copy}
            >
              <Link2 />
            </Button>
          </SimpleTooltip>
          <WithPermission permissions={{ permission: { classes: ["update"] } }}>
            <SimpleTooltip content="Edit class">
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Edit class"
                render={edit}
              >
                <SquarePen />
              </Button>
            </SimpleTooltip>
          </WithPermission>
          {!published && (
            <WithPermission
              permissions={{ permission: { classes: ["delete"] } }}
            >
              <SimpleTooltip content="Delete class">
                <Button
                  variant="ghost-destructive"
                  size="icon-sm"
                  aria-label="Delete class"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 />
                </Button>
              </SimpleTooltip>
            </WithPermission>
          )}
        </>
      ) : (
        <>
          <PublishClassButton
            classId={id}
            hasSchedules={hasSchedules}
            published={justPublished}
            onSuccess={() => setJustPublished(true)}
          />
          <DropdownMenu
            modal={false}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          >
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-sm"
                  aria-label="More actions"
                />
              }
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <WithPermission
                permissions={{ permission: { classes: ["update"] } }}
              >
                <DropdownMenuItem render={edit}>
                  <SquarePen />
                  Edit class
                </DropdownMenuItem>
              </WithPermission>
              <DropdownMenuItem onClick={copy}>
                <Link2 />
                Copy link
              </DropdownMenuItem>
              {!published && (
                <WithPermission
                  permissions={{ permission: { classes: ["delete"] } }}
                >
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 />
                    Delete class
                  </DropdownMenuItem>
                </WithPermission>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      <WithPermission permissions={{ permission: { classes: ["delete"] } }}>
        <AlertDialog
          open={deleting}
          onOpenChange={(next) => {
            if (!remove.isPending) setDeleting(next);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes the draft class and its schedules.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={remove.isPending}>
                Keep class
              </AlertDialogCancel>
              <Button
                variant="destructive"
                pending={remove.isPending}
                onClick={() =>
                  remove.mutate(
                    { classId: id },
                    {
                      onSuccess: () => {
                        onDelete();
                      },
                    },
                  )
                }
              >
                Delete class
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </WithPermission>
    </>
  );
}
