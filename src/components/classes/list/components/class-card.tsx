"use client";

import { SquarePen } from "lucide-react";
import { SimpleTooltip } from "@/components/ui/tooltip";

import { Button } from "@/components/ui/button";

import { Card, CardContent } from "@/components/ui/card";
import { WithPermission } from "@/components/utils/with-permission";
import { useImageUrl } from "@/lib/build-image-url";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";
import { classTimeZoneSuffix } from "@/lib/time-zone";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import type { ListClass } from "@/models/class";
import { monthDay } from "../../day-labels";
import Link from "next/link";
import type { MouseEventHandler } from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { TypographyRegBold, TypographySmall } from "../../../ui/typography";

export function ClassCard({
  classData,
  onClickAction,
}: {
  classData: ListClass;
  onClickAction?: MouseEventHandler<HTMLButtonElement>;
}) {
  const imageSrc = useImageUrl(classData.image);
  const timeZone = useDisplayTimeZone();

  return (
    <Card size="sm" interactive className="relative w-full max-w-64.5">
      {/* Button that covers the entire card*/}
      <button
        type="button"
        data-overlay
        aria-label={`Open ${classData.name}`}
        className="absolute inset-0 cursor-pointer"
        onClick={onClickAction}
      ></button>

      {/* Edit button (prevents bubbling to main press area) */}
      <WithPermission permissions={{ permission: { classes: ["update"] } }}>
        <SimpleTooltip content={"Edit Class"}>
          <Button
            variant="outline"
            size="icon"
            className="absolute right-6 top-6 z-10"
            aria-label={`Edit ${classData.name}`}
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
          </Button>
        </SimpleTooltip>
      </WithPermission>

      <CardContent>
        <div className="flex flex-col gap-2">
          <UserAvatar
            size="full"
            src={imageSrc}
            fallbackText={classData.name}
          />

          <div className="flex flex-col items-start">
            {classData.lowerLevel && classData.upperLevel ? (
              <TypographySmall tone="primary-muted" className="mb-1">
                {classData.lowerLevel === classData.upperLevel ? (
                  <>Level {classData.lowerLevel}</>
                ) : (
                  <>
                    Level {classData.lowerLevel}-{classData.upperLevel}
                  </>
                )}
              </TypographySmall>
            ) : null}

            <TypographyRegBold className="mb-0.5">
              {classData.name}
            </TypographyRegBold>

            <TypographySmall className="mb-4">
              {classData.schedules.length > 0 ? (
                <>
                  {classData.schedules.slice(0, 2).map((schedule) => (
                    <span key={schedule.id} className="block">
                      {formatScheduleRecurrence(schedule.rule, {
                        style: "short",
                      })}{" "}
                      |{" "}
                      {formatTimeRange(
                        schedule.localStartTime,
                        schedule.localEndTime,
                      )}
                      {classTimeZoneSuffix(schedule.tzid, timeZone)}
                      {schedule.until && (
                        <>
                          {" · "}
                          <span className="whitespace-nowrap">
                            until {monthDay(schedule.until)}
                          </span>
                        </>
                      )}
                    </span>
                  ))}
                  {classData.schedules.length > 2 && (
                    <span>+{classData.schedules.length - 2} more</span>
                  )}
                </>
              ) : classData.published ? (
                "No upcoming schedules"
              ) : (
                "No schedules yet"
              )}
            </TypographySmall>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
